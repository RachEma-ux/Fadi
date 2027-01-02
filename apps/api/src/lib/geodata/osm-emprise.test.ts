/**
 * GEO-OSM · lecture par mailles auprès du fournisseur Overpass : stockage en mémoire et transport simulé (aucune base,
 * aucun appel réseau réel). Réponses Overpass synthétiques, identifiées comme telles.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  blocAnonymise, entreeCatalogueOsm, MOTIFS_OSM, OCTETS_MAX_MAILLE_OSM, reponseObjetsEmpriseOsm, type CoucheOsm, type LectureFicheConnecteur, type LectureMaille, COUCHES_OSM_EMPRISE, empriseMaille,
} from "@parcours/geodata-model";
import { lireFicheConnecteur } from "./fiche-connecteur.js";
import {
  AGENT_OSM, agentOsm, CLE_FICHE_OSM, connexionsOsm, lireCorpsBorne, semaphoreOsm, ficheOsm, fournisseurOsm, lireMaillesOsm, RECUL_MS, reinitialiserOsm, type MailleStockee, type StockageOsm, type TransportOsm,
} from "./osm-emprise.js";

/** Dossier des fiches livrées (dépôt) : la fiche OSM relue en PR. */
const SOURCES = fileURLToPath(new URL("../../../../../docs/geodata/sources/", import.meta.url));
const FICHE = lireFicheConnecteur(CLE_FICHE_OSM, SOURCES);

/** Stockage en mémoire d'un espace ; `journal` partagé entre espaces pour le budget du fournisseur. */
function stockageMemoire(journal: Date[] = []): StockageOsm & { mailles: Map<string, MailleStockee>; requetes: Date[]; empreintes: string[] } {
  const mailles = new Map<string, MailleStockee>();
  const requetes: Date[] = [];
  const empreintes: string[] = [];
  const cle = (c: CoucheOsm, m: string) => `${c}/${m}`;
  return {
    mailles, requetes, empreintes,
    async lire(c, ms) { return ms.flatMap((m) => { const s = mailles.get(cle(c, m)); return s ? [s] : []; }); },
    async ecrireLue(c, m, l: Extract<LectureMaille, { etat: "lue" }>, t, ficheEmpreinte) {
      mailles.set(cle(c, m), { maille: m, etat: "lue", motif: null, baseOsm: l.baseOsm, lueLe: t.toISOString(), tenteeLe: t.toISOString(), ficheEmpreinte, nbObjets: l.objets.length, ecartes: l.ecartes, objets: l.objets });
    },
    async ecrireNonEvaluee(c, m, motif, t) {
      const s = mailles.get(cle(c, m));
      mailles.set(cle(c, m), s?.etat === "lue" ? { ...s, tenteeLe: t.toISOString() }
        : { maille: m, etat: "non-evaluee", motif, baseOsm: null, lueLe: null, tenteeLe: t.toISOString(), ficheEmpreinte: null, nbObjets: 0, ecartes: 0, objets: [] });
    },
    async requetesDepuis(d) { return journal.filter((t) => t >= d).length; },
    async requetesEspaceDepuis(d) { return requetes.filter((t) => t >= d).length; },
    async noterRequete(_c, _s, t, ficheEmpreinte) { requetes.push(t); journal.push(t); empreintes.push(ficheEmpreinte); },
  };
}

/** Réponse Overpass synthétique : une voie primaire dans la maille demandée (lue dans la requête). */
function transportSynthetique(statut = 200): TransportOsm & { appels: { url: string; body: string; headers: Record<string, string> }[] } {
  const appels: { url: string; body: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    appels.push({ url, body: decodeURIComponent(init.body), headers: init.headers });
    const [s, o, n, e] = /\(([-\d.]+,[-\d.]+,[-\d.]+,[-\d.]+)\)/.exec(decodeURIComponent(init.body))![1]!.split(",").map(Number) as [number, number, number, number];
    const corps = JSON.stringify({ osm3s: { timestamp_osm_base: "2026-12-22T03:00:00Z" }, elements: [
      { type: "way", id: Math.round(o * 1000), tags: { highway: "primary" }, geometry: [{ lon: o + 0.001, lat: s + 0.005 }, { lon: e - 0.001, lat: n - 0.005 }] },
    ] });
    return new Response(statut === 200 ? corps : "", { status: statut });
  }) as unknown as TransportOsm & { appels: typeof appels };
  f.appels = appels;
  return f;
}

/** Hôte de la fiche livrée ; le transport est simulé (aucun appel réseau). */
const FOURNISSEUR = { url: "https://overpass.private.coffee/api/interpreter", budgetJour: 50 };
const T = new Date("2026-12-22T04:00:00Z");
const BLOC = blocAnonymise([-7.3253, 33.7035, -7.3140, 33.7130]).mailles;

describe("GEO-OSM, fournisseur réglé", () => {
  it("n'a aucune valeur par défaut : sans adresse ou sans budget, aucun fournisseur", () => {
    expect(fournisseurOsm({}, FICHE)).toEqual({ etat: "absent" });
    expect(fournisseurOsm({ OSM_OVERPASS_URL: FOURNISSEUR.url }, FICHE)).toEqual({ etat: "absent" });
    expect(fournisseurOsm({ OSM_OVERPASS_BUDGET_JOUR: "50" }, FICHE)).toEqual({ etat: "absent" });
    expect(fournisseurOsm({ OSM_OVERPASS_URL: FOURNISSEUR.url, OSM_OVERPASS_BUDGET_JOUR: "50" }, FICHE)).toEqual({ etat: "configure", fournisseur: { ...FOURNISSEUR, agent: AGENT_OSM } });
  });
  it("refuse le serveur public overpass-api.de et une adresse non https, avec le motif", () => {
    const r = (url: string) => fournisseurOsm({ OSM_OVERPASS_URL: url, OSM_OVERPASS_BUDGET_JOUR: "50" }, FICHE);
    expect(r("https://overpass-api.de/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/exclu/) });
    expect(r("https://lz4.overpass-api.de/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/exclu/) });
    expect(r("http://overpass.private.coffee/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/https/) });
  });
  // P2-3 de la revue E-27 : hôte normalisé, adresse IP refusée, liste fermée de la fiche, refus jamais avalé.
  it("compare l'hôte normalisé à la liste fermée de la fiche : casse et point final ne contournent rien", () => {
    const r = (url: string) => fournisseurOsm({ OSM_OVERPASS_URL: url, OSM_OVERPASS_BUDGET_JOUR: "50" }, FICHE);
    expect(r("https://OVERPASS.private.coffee./api/interpreter")).toMatchObject({ etat: "configure" });
    expect(r("https://overpass-api.de./api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/exclu/) });
    expect(r("https://OVERPASS-API.DE/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/exclu/) });
    expect(r("https://127.0.0.1/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/adresse IP/) });
    expect(r("https://[::1]/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/adresse IP/) });
    expect(r("https://overpass.private.coffee:8443/api/interpreter")).toMatchObject({ etat: "refuse", motif: expect.stringMatching(/port/) });
    expect(r("https://overpass.exemple.test/api/interpreter")).toMatchObject({ etat: "refuse", motif: "hôte overpass.exemple.test absent de la fiche de source" });
    expect(r("https://private.coffee.attaquant.test/api")).toMatchObject({ etat: "refuse" });
    expect(fournisseurOsm({ OSM_OVERPASS_URL: FOURNISSEUR.url, OSM_OVERPASS_BUDGET_JOUR: "50" }, { etat: "absente", motif: "x" })).toMatchObject({ etat: "refuse" });
  });
  it("le refus est rendu sur chaque maille, jamais confondu avec « aucun fournisseur », et rien ne part", async () => {
    const tr = transportSynthetique();
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: stockageMemoire(), fournisseur: null, refusFournisseur: "hôte overpass.exemple.test absent de la fiche de source", transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(r.etats.every((e) => e.motif === `${MOTIFS_OSM.fournisseurRefuse} hôte overpass.exemple.test absent de la fiche de source.`)).toBe(true);
    // Un fournisseur injecté hors de la liste est refusé aussi (défense en profondeur).
    const tr2 = transportSynthetique();
    const r2 = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: stockageMemoire(), fournisseur: { url: "https://overpass.exemple.test/api", budgetJour: 50 }, transport: tr2, maintenant: () => T });
    expect(tr2.appels).toHaveLength(0);
    expect(r2.etats[0]?.motif).toMatch(/hôte absent de la fiche/);
  });
  it("aucune redirection n'est suivie : une réponse 3xx rend la maille non évaluée", async () => {
    const vus: string[] = [];
    const redirige = (async (_u: string, init: { redirect: string }) => { vus.push(init.redirect); return new Response("", { status: 302, headers: { location: "https://ailleurs.exemple.test/" } }); }) as unknown as TransportOsm;
    const st = stockageMemoire();
    const r = await lireMaillesOsm("voirie", BLOC.slice(0, 1), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: redirige, maintenant: () => T });
    expect(vus).toEqual(["manual"]);
    expect(r.etats[0]).toMatchObject({ etat: "non-evaluee", motif: MOTIFS_OSM.redirection });
    expect(st.requetes).toHaveLength(1);
  });
  it("le User-Agent nomme l'application, sans adresse électronique ni donnée personnelle", () => {
    expect(AGENT_OSM).toMatch(/^Fadi-GeoData\//);
    expect(AGENT_OSM).not.toMatch(/@/);
    expect(agentOsm("https://service.exemple.test/chemin")).toBe("Fadi-GeoData/1.0 (contexte OpenStreetMap a l'emprise; https://service.exemple.test)");
    expect(() => agentOsm("mailto:quelqu@exemple.test")).toThrow(/sans adresse/);
    expect(() => agentOsm("https://quelqu@exemple.test")).toThrow(/sans adresse/);
  });
});

describe("GEO-OSM, lecture des mailles", () => {
  beforeEach(() => reinitialiserOsm());

  it("sans fournisseur : chaque maille est non évaluée, aucune requête", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: null, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(r.etats.every((e) => e.etat === "non-evaluee" && e.motif === MOTIFS_OSM.fournisseurAbsent)).toBe(true);
    expect(r.lues).toHaveLength(0);
  });

  it("lit chaque maille une fois, une requête par maille avec sa seule emprise, puis sert le cache sans requête", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r1 = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(9);
    expect(tr.appels[0]!.headers["User-Agent"]).toBe(AGENT_OSM);
    expect(tr.appels[0]!.url).toBe(FOURNISSEUR.url);
    expect(r1.etats.every((e) => e.etat === "lue" && !e.cache && e.nbObjets === 1)).toBe(true);
    const r2 = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(9);
    expect(r2.etats.every((e) => e.etat === "lue" && e.cache)).toBe(true);
  });

  it("au quota du jour, les mailles restantes sont non évaluées avec le motif", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r = await lireMaillesOsm("bati", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: { ...FOURNISSEUR, budgetJour: 4 }, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(4);
    expect(r.etats.filter((e) => e.motif === MOTIFS_OSM.budget)).toHaveLength(5);
  });

  it("le quota se compte depuis minuit, heure suisse (G7-016)", async () => {
    const depuis: string[] = [];
    const st = { ...stockageMemoire(), requetesDepuis: async (d: Date) => { depuis.push(d.toISOString()); return 0; } };
    // 23 h 30 UTC le 22.12 : déjà le 23.12 en Suisse.
    await lireMaillesOsm("voirie", BLOC.slice(0, 1), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => new Date("2026-12-22T23:30:00Z") });
    expect(depuis).toEqual(["2026-12-22T23:00:00.000Z"]);
  });

  it("le quota atteint est gardé avec la maille : la Planche reçoit ce motif le jour même, « Zone non lue. » le lendemain", async () => {
    const st = stockageMemoire();
    await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: { ...FOURNISSEUR, budgetJour: 4 }, transport: transportSynthetique(), maintenant: () => T });
    const m = BLOC[8]!;
    const [o, s, e, n] = empriseMaille(m);
    const refus = async (quand: Date) => reponseObjetsEmpriseOsm("voirie", COUCHES_OSM_EMPRISE.voirie.versionId, [o + 0.001, s + 0.001, e - 0.001, n - 0.001], await st.lire("voirie", [m]), 5000, quand, FICHE);
    expect(await refus(T)).toMatchObject({ statut: 409, extra: { mailles: [{ maille: m, motif: MOTIFS_OSM.budget }] } });
    expect(await refus(new Date("2026-12-22T22:59:59Z"))).toMatchObject({ extra: { mailles: [{ motif: MOTIFS_OSM.budget }] } });
    expect(await refus(new Date("2026-12-22T23:00:00Z"))).toMatchObject({ statut: 409, extra: { mailles: [{ motif: MOTIFS_OSM.nonLue }] } });
    // Une maille déjà lue n'est jamais remplacée par le quota.
    expect([...st.mailles.values()].filter((x) => x.etat === "lue")).toHaveLength(4);
  });

  it("un 429 suspend les requêtes suivantes (recul), sans maille vide", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique(429);
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(1);
    expect(r.etats.every((e) => e.etat === "non-evaluee")).toBe(true);
    expect(r.etats.slice(1).every((e) => e.motif === MOTIFS_OSM.recul)).toBe(true);
  });

  it("un fournisseur muet ou injoignable suspend les requêtes suivantes : un seul délai pour tout le bloc, puis tout se lit", async () => {
    const st = stockageMemoire();
    let appels = 0;
    const muet = (async () => { appels++; throw new DOMException("délai", "TimeoutError"); }) as TransportOsm;
    const lire = (transport: TransportOsm, quand: number) => lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport, maintenant: () => new Date(T.getTime() + quand) });
    const r = await lire(muet, 0);
    expect(appels).toBe(1);
    expect(r.etats.map((e) => e.motif)).toEqual([MOTIFS_OSM.indisponible, ...BLOC.slice(1).map(() => MOTIFS_OSM.recul)]);
    const tr = transportSynthetique();
    await lire(tr, RECUL_MS - 1);
    expect(tr.appels).toHaveLength(0);
    expect((await lire(tr, RECUL_MS)).etats.every((e) => e.etat === "lue")).toBe(true);
  });

  it("une panne rend la maille non évaluée ; une relecture qui échoue garde la maille lue périmée et le dit", async () => {
    const st = stockageMemoire();
    await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    reinitialiserOsm();
    const plusTard = new Date(T.getTime() + 31 * 86_400_000);
    const panne = (async () => { throw new Error("réseau"); }) as TransportOsm;
    const r = await lireMaillesOsm("voirie", BLOC.slice(0, 1), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: panne, maintenant: () => plusTard });
    expect(r.etats[0]).toMatchObject({ etat: "lue", perimee: true, motif: MOTIFS_OSM.indisponible });
  });

  it("site privé actif : rien n'est lu à la vue, seul le cache est servi", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: true, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(r.etats.every((e) => e.motif === MOTIFS_OSM.sitePrive)).toBe(true);
  });

  it("site privé actif et geste explicite : seul le bloc anonymisé entier sort, maille par maille, les mailles en cache ne sortent pas", async () => {
    const st = stockageMemoire();
    await lireMaillesOsm("voirie", BLOC.slice(0, 2), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const tr = transportSynthetique();
    const partiel = await lireMaillesOsm("voirie", BLOC.slice(0, 5), { mode: "bloc", sitePriveActif: true, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(partiel.etats.slice(2).every((e) => e.motif === MOTIFS_OSM.sitePrive)).toBe(true);
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "bloc", sitePriveActif: true, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(7);
    // Chaque requête ne porte que l'emprise d'une maille du bloc : aucune géométrie ni identifiant de site.
    for (const a of tr.appels) expect(a.body).toMatch(/^data=\[out:json\]\[timeout:60\]\[maxsize:\d+\];way\["highway"~"[^"]+"\]\([-\d.]+,[-\d.]+,[-\d.]+,[-\d.]+\);out tags geom;$/);
    expect(r.etats.every((e) => e.etat === "lue")).toBe(true);
  });
});

describe("GEO-OSM, route objets-emprise de la Planche", () => {
  beforeEach(() => reinitialiserOsm());
  it("refuse avec les mailles à lire tant qu'une maille de l'emprise manque, puis rend les objets avec highway", async () => {
    const st = stockageMemoire();
    const emprise = [-7.325328, 33.703494, -7.313990, 33.712969] as const;
    const avant = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, await st.lire("voirie", BLOC), 5000, T, FICHE);
    expect(avant).toMatchObject({ statut: 409, code: "osm-non-evalue" });
    if (avant.statut !== 409) throw new Error();
    expect(avant.message).toContain("-733_3370");
    await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const autre = blocAnonymise([-7.335, 33.70, -7.334, 33.701]).mailles;
    await lireMaillesOsm("voirie", autre, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const tout = [...await st.lire("voirie", BLOC), ...await st.lire("voirie", autre)];
    const apres = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, tout, 5000, T, FICHE);
    expect(apres.statut).toBe(200);
    if (apres.statut !== 200) throw new Error();
    const objets = apres.corps["objets"] as { proprietes: Record<string, unknown> }[];
    expect(objets.length).toBeGreaterThan(0);
    expect(objets.every((o) => o.proprietes["highway"] === "primary" && o.proprietes["classe"] === "principale")).toBe(true);
    expect(apres.corps["attribution"]).toBe("© contributeurs OpenStreetMap (ODbL)");
    expect(reponseObjetsEmpriseOsm("voirie", "autre-version", emprise, tout, 5000, T, FICHE).statut).toBe(404);
    expect(reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, tout, 0, T, FICHE).statut).toBe(413);
  });
});

// ——— Fiche de connecteur (règle du 22.12.2026) : témoins absente, invalide, usage non couvert, fiche modifiée ———

describe("GEO-OSM, fiche de connecteur", () => {
  const dossiers: string[] = [];
  beforeEach(() => reinitialiserOsm());
  afterEach(() => { for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true }); });
  const brute = () => JSON.parse(readFileSync(join(SOURCES, "connecteurs", `${CLE_FICHE_OSM}.json`), "utf8")) as Record<string, unknown>;
  /** Dossier temporaire avec une fiche (objet ou texte) ; `null` : aucune fiche. */
  const dossierAvec = (fiche: Record<string, unknown> | string | null): string => {
    const d = mkdtempSync(join(tmpdir(), "fiche-osm-"));
    dossiers.push(d);
    mkdirSync(join(d, "connecteurs"));
    if (fiche !== null) writeFileSync(join(d, "connecteurs", `${CLE_FICHE_OSM}.json`), typeof fiche === "string" ? fiche : JSON.stringify(fiche, null, 2));
    return d;
  };
  const lire = (fiche: LectureFicheConnecteur, st = stockageMemoire(), tr = transportSynthetique()) =>
    lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, fiche, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });

  it("la fiche livrée est valide, et ne déclare autorisé aucun usage incertain", () => {
    expect(FICHE.etat).toBe("valide");
    if (FICHE.etat !== "valide") throw new Error();
    expect(FICHE.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(FICHE.fiche.droits).toMatchObject({ consultation: "autorise", stockage: "autorise", export: "autorise", partage: "inconnu", telechargement: "inconnu", tuiles: "inconnu" });
    expect(FICHE.fiche.hotes).toEqual(["overpass.private.coffee"]);
    expect(FICHE.fiche.mention).toBe("Contenu OpenStreetMap, non vérifié");
    expect(ficheOsm(SOURCES)).toEqual(FICHE);
  });

  it("fiche absente : aucune requête, cache non servi, maille non évaluée avec le motif, couche absente du catalogue", async () => {
    const absente = lireFicheConnecteur(CLE_FICHE_OSM, dossierAvec(null));
    expect(absente.etat).toBe("absente");
    const st = stockageMemoire();
    await lire(FICHE, st);
    expect((await st.lire("voirie", BLOC)).every((m) => m.etat === "lue")).toBe(true);
    const tr = transportSynthetique();
    const r = await lire(absente, st, tr);
    expect(tr.appels).toHaveLength(0);
    expect(r.lues).toHaveLength(0);
    expect(r.etats.every((e) => e.etat === "non-evaluee" && /^Fiche de source absente/.test(e.motif ?? ""))).toBe(true);
    expect(entreeCatalogueOsm("voirie", BLOC, absente)).toBeNull();
    expect(reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", [-7.3253, 33.7035, -7.3140, 33.7130], [], 5000, T, absente).statut).toBe(404);
  });

  it("fiche invalide (JSON illisible, hôte en adresse IP, droit manquant, clé différente) : même refus, motif nommé", async () => {
    const ip = { ...brute(), hotes: ["127.0.0.1"] };
    const sansDroit = brute(); delete (sansDroit["droits"] as Record<string, unknown>)["export"];
    const autreCle = { ...brute(), cle: "autre-connecteur" };
    for (const [fiche, motif] of [["{ pas du JSON", /JSON illisible/], [ip, /hôte refusé : 127\.0\.0\.1/], [sansDroit, /droit « export »/], [autreCle, /clé autre-connecteur/]] as const) {
      const l = lireFicheConnecteur(CLE_FICHE_OSM, dossierAvec(fiche as Record<string, unknown> | string));
      expect(l.etat).toBe("invalide");
      const tr = transportSynthetique();
      const r = await lire(l, stockageMemoire(), tr);
      expect(tr.appels).toHaveLength(0);
      expect(r.etats[0]?.motif).toMatch(/^Fiche de source invalide/);
      expect(r.etats[0]?.motif).toMatch(motif);
      expect(entreeCatalogueOsm("voirie", BLOC, l)).toBeNull();
    }
  });

  it("usage non couvert : stockage incertain = aucune requête ; export incertain = couche inactive au catalogue et pour la Planche", async () => {
    const f = brute();
    const stockageIncertain = lireFicheConnecteur(CLE_FICHE_OSM, dossierAvec({ ...f, droits: { ...(f["droits"] as object), stockage: "inconnu" } }));
    expect(stockageIncertain.etat).toBe("valide");
    const tr = transportSynthetique();
    const r = await lire(stockageIncertain, stockageMemoire(), tr);
    expect(tr.appels).toHaveLength(0);
    expect(r.etats[0]?.motif).toBe("Usage non couvert par la fiche de source : stockage");

    const st = stockageMemoire();
    await lire(FICHE, st);
    const exportIncertain = lireFicheConnecteur(CLE_FICHE_OSM, dossierAvec({ ...f, droits: { ...(f["droits"] as object), export: "inconnu" } }));
    expect(entreeCatalogueOsm("voirie", BLOC, FICHE)).not.toBeNull();
    expect(entreeCatalogueOsm("voirie", BLOC, exportIncertain)).toBeNull();
    const emprise = [-7.3253, 33.7035, -7.3140, 33.7130] as const;
    expect(reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, await st.lire("voirie", BLOC), 5000, T, exportIncertain).statut).toBe(404);
  });

  it("fiche modifiée : nouvelle empreinte pour les lectures suivantes, les mailles déjà lues et le journal gardent l'ancienne", async () => {
    const st = stockageMemoire();
    const premiere = BLOC.slice(0, 4);
    await lireMaillesOsm("voirie", premiere, { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const modifiee = lireFicheConnecteur(CLE_FICHE_OSM, dossierAvec({ ...brute(), titre: "Contexte OpenStreetMap lu à l'emprise (fiche relue)" }));
    if (FICHE.etat !== "valide" || modifiee.etat !== "valide") throw new Error("fiches valides attendues");
    expect(modifiee.empreinte).not.toBe(FICHE.empreinte);
    await lire(modifiee, st);
    const lues = await st.lire("voirie", BLOC);
    expect(lues.filter((m) => premiere.includes(m.maille)).every((m) => m.ficheEmpreinte === FICHE.empreinte)).toBe(true);
    expect(lues.filter((m) => !premiere.includes(m.maille)).every((m) => m.ficheEmpreinte === modifiee.empreinte)).toBe(true);
    expect(st.empreintes).toEqual([...premiere.map(() => FICHE.empreinte), ...BLOC.slice(4).map(() => modifiee.empreinte)]);
    // La réponse à la Planche cite les deux empreintes en vigueur à la lecture des mailles servies.
    const [o, sud, e, n] = blocAnonymise([-7.3253, 33.7035, -7.3140, 33.7130]).emprise;
    const r = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", [o + 1e-4, sud + 1e-4, e - 1e-4, n - 1e-4], lues, 5000, T, modifiee);
    if (r.statut !== 200) throw new Error(String(r.statut));
    expect((r.corps["ficheConnecteur"] as { empreintes: string[] }).empreintes).toEqual([FICHE.empreinte, modifiee.empreinte].sort());
  });
});

// ——— Revue E-27, P2-4 : borne de 10 Mo appliquée pendant la lecture, comptée en octets ———

describe("GEO-OSM, corps de réponse borné en octets", () => {
  beforeEach(() => reinitialiserOsm());
  /** Flux synthétique de `n` morceaux de `taille` octets ; compte les morceaux réellement tirés. */
  const flux = (n: number, taille: number, octet = 0x20) => {
    const etat = { tires: 0, annule: false };
    const corps = new ReadableStream<Uint8Array>({
      pull(c) { if (etat.tires >= n) { c.close(); return; } etat.tires++; c.enqueue(new Uint8Array(taille).fill(octet)); },
      cancel() { etat.annule = true; },
    }, { highWaterMark: 0 });
    return { corps, etat };
  };

  it("s'arrête dès que la borne est dépassée : lecture annulée, rien de plus n'est tiré", async () => {
    const { corps, etat } = flux(100, 1024);
    const r = await lireCorpsBorne(new Response(corps), 4 * 1024);
    expect(r).toEqual({ ok: false, octetsLus: 5 * 1024 });
    expect(etat.tires).toBe(5);
    expect(etat.annule).toBe(true);
  });

  it("compte les octets, pas les caractères : « é » pèse 2 octets", async () => {
    const texte = "é".repeat(3000);
    expect((await lireCorpsBorne(new Response(texte), 4000)).ok).toBe(false);
    expect(await lireCorpsBorne(new Response(texte), 6000)).toEqual({ ok: true, texte });
  });

  it("refuse avant toute lecture quand Content-Length annonce plus que la borne", async () => {
    const { corps, etat } = flux(1, 10);
    const r = await lireCorpsBorne(new Response(corps, { headers: { "content-length": String(OCTETS_MAX_MAILLE_OSM + 1) } }), OCTETS_MAX_MAILLE_OSM);
    expect(r.ok).toBe(false);
    expect(etat.tires).toBe(0);
  });

  it("une réponse du fournisseur au-delà de 10 Mo rend la maille non évaluée « trop lourde », sans la lire en entier", async () => {
    const { corps, etat } = flux(64, 1024 * 1024);
    const tr = (async () => new Response(corps, { status: 200 })) as unknown as TransportOsm;
    const r = await lireMaillesOsm("voirie", BLOC.slice(0, 1), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: stockageMemoire(), fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(r.etats[0]).toMatchObject({ etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd });
    expect(etat.tires).toBe(11);
    expect(etat.annule).toBe(true);
  });
});

// ——— Revue E-27, P3 : deux connexions au plus, budget du jour jamais dépassé par des appels simultanés ———

describe("GEO-OSM, connexions et budget sous appels simultanés", () => {
  beforeEach(() => reinitialiserOsm());
  const bloc = (lon: number) => blocAnonymise([lon, 33.7035, lon + 0.001, 33.7045]).mailles;

  it("jamais plus de deux requêtes en vol, même quand une place se libère pendant qu'une troisième attend", async () => {
    let enVol = 0, max = 0;
    const base = transportSynthetique();
    const lent = (async (url: string, init: Parameters<TransportOsm>[1]) => {
      enVol++; max = Math.max(max, enVol);
      await new Promise((r) => setTimeout(r, 2));
      try { return await base(url, init); } finally { enVol--; }
    }) as TransportOsm;
    const st = stockageMemoire();
    await Promise.all([-7.33, -7.23, -7.13, -7.03].map((lon) =>
      lireMaillesOsm("voirie", bloc(lon), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: { ...FOURNISSEUR, budgetJour: 1000 }, transport: lent, maintenant: () => T })));
    expect(base.appels).toHaveLength(36);
    expect(max).toBe(2);
    expect(connexionsOsm()).toBe(0);
  });

  it("une place rendue passe au premier en attente : un nouvel arrivant dans le même instant attend (jamais 3)", async () => {
    await semaphoreOsm.prendre();
    await semaphoreOsm.prendre();
    let troisieme = false, quatrieme = false;
    const p3 = semaphoreOsm.prendre().then(() => { troisieme = true; });
    semaphoreOsm.rendre();
    const p4 = semaphoreOsm.prendre().then(() => { quatrieme = true; });
    await p3;
    await new Promise((r) => setTimeout(r, 1));
    expect(troisieme).toBe(true);
    expect(quatrieme).toBe(false);
    expect(connexionsOsm()).toBe(2);
    semaphoreOsm.rendre();
    await p4;
    expect(connexionsOsm()).toBe(2);
    semaphoreOsm.rendre(); semaphoreOsm.rendre();
    expect(connexionsOsm()).toBe(0);
  });

  it("le budget du jour est réservé avant la lecture du journal : deux appels simultanés ne le dépassent pas", async () => {
    const st = stockageMemoire();
    const lire = st.requetesDepuis.bind(st);
    // Journal lu puis rendu avec retard (latence de la base) : sans réservation, les deux appels liraient le même compte
    // et partiraient tous les deux.
    st.requetesDepuis = async (d) => { const n = await lire(d); await new Promise((r) => setTimeout(r, 2)); return n; };
    const tr = transportSynthetique();
    const [a, b] = await Promise.all([-7.33, -7.23].map((lon) =>
      lireMaillesOsm("voirie", bloc(lon), { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: { ...FOURNISSEUR, budgetJour: 5 }, transport: tr, maintenant: () => T })));
    expect(tr.appels).toHaveLength(5);
    expect(st.requetes).toHaveLength(5);
    expect([...a!.etats, ...b!.etats].filter((e) => e.motif === MOTIFS_OSM.budget)).toHaveLength(13);
  });

  it("une requête qui s'achève pendant la lecture du journal reste comptée : le budget n'est jamais dépassé (revue P3-3)", async () => {
    const st = stockageMemoire();
    const lire = st.requetesDepuis.bind(st);
    let libererY!: () => void; const finY = new Promise<void>((r) => { libererY = r; });
    let libererX!: () => void; const finX = new Promise<void>((r) => { libererX = r; });
    let lectureX!: () => void; const xLit = new Promise<void>((r) => { lectureX = r; });
    let appelsJournal = 0;
    // 2e lecture du journal (celle de X) : photographie prise AVANT que Y n'écrive sa requête, rendue après.
    st.requetesDepuis = async (d) => { const n = await lire(d); if (++appelsJournal === 2) { lectureX(); await finX; } return n; };
    let yEnVol!: () => void; const yPart = new Promise<void>((r) => { yEnVol = r; });
    const base = transportSynthetique();
    let appels = 0;
    const tr = (async (url: string, init: Parameters<TransportOsm>[1]) => { appels++; if (appels === 1) { yEnVol(); await finY; } return base(url, init); }) as TransportOsm;
    const o = { mode: "vue" as const, sitePriveActif: false, fiche: FICHE, stockage: st, fournisseur: { ...FOURNISSEUR, budgetJour: 1 }, transport: tr, maintenant: () => T };
    const y = lireMaillesOsm("voirie", ["-733_3370"], o);
    await yPart;
    const x = lireMaillesOsm("voirie", ["-723_3370"], o);
    await xLit;
    libererY(); await y;
    libererX();
    const rx = await x;
    expect(appels).toBe(1);
    expect(rx.etats[0]!.motif).toBe(MOTIFS_OSM.budget);
  });

  it("le corps d'une réponse non lue (5xx, 429, 3xx, erreur) est annulé (revue P3-4)", async () => {
    for (const statut of [503, 429, 302, 404]) {
      reinitialiserOsm();
      let annule = false;
      const corps = new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode("x")); }, cancel() { annule = true; } });
      const tr = (async () => new Response(corps, { status: statut, headers: statut === 302 ? { Location: "https://ailleurs.invalid/" } : {} })) as unknown as TransportOsm;
      const r = await lireMaillesOsm("voirie", ["-733_3370"], { mode: "vue", sitePriveActif: false, fiche: FICHE, stockage: stockageMemoire(), fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
      expect(r.etats[0]!.etat).toBe("non-evaluee");
      expect(annule, `statut ${statut}`).toBe(true);
    }
  });
});
