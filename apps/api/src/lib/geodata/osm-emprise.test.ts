/**
 * GEO-OSM · lecture par mailles auprès du fournisseur Overpass : stockage en mémoire et transport simulé (aucune base,
 * aucun appel réseau réel). Réponses Overpass synthétiques, identifiées comme telles.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { blocAnonymise, MOTIFS_OSM, reponseObjetsEmpriseOsm, type CoucheOsm, type LectureMaille } from "@parcours/geodata-model";
import { AGENT_OSM, agentOsm, fournisseurOsm, lireMaillesOsm, reinitialiserOsm, type MailleStockee, type StockageOsm, type TransportOsm } from "./osm-emprise.js";

function stockageMemoire(): StockageOsm & { mailles: Map<string, MailleStockee>; requetes: Date[] } {
  const mailles = new Map<string, MailleStockee>();
  const requetes: Date[] = [];
  const cle = (c: CoucheOsm, m: string) => `${c}/${m}`;
  return {
    mailles, requetes,
    async lire(c, ms) { return ms.flatMap((m) => { const s = mailles.get(cle(c, m)); return s ? [s] : []; }); },
    async ecrireLue(c, m, l: Extract<LectureMaille, { etat: "lue" }>, t) {
      mailles.set(cle(c, m), { maille: m, etat: "lue", motif: null, baseOsm: l.baseOsm, lueLe: t.toISOString(), tenteeLe: t.toISOString(), nbObjets: l.objets.length, ecartes: l.ecartes, objets: l.objets });
    },
    async ecrireNonEvaluee(c, m, motif, t) {
      const s = mailles.get(cle(c, m));
      mailles.set(cle(c, m), s?.etat === "lue" ? { ...s, tenteeLe: t.toISOString() }
        : { maille: m, etat: "non-evaluee", motif, baseOsm: null, lueLe: null, tenteeLe: t.toISOString(), nbObjets: 0, ecartes: 0, objets: [] });
    },
    async requetesDepuis(d) { return requetes.filter((t) => t >= d).length; },
    async noterRequete(_c, _s, t) { requetes.push(t); },
  };
}

/** Réponse Overpass synthétique : une voie primaire dans la maille demandée (lue dans la requête). */
function transportSynthetique(statut = 200): TransportOsm & { appels: { url: string; body: string; headers: Record<string, string> }[] } {
  const appels: { url: string; body: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    appels.push({ url, body: decodeURIComponent(init.body), headers: init.headers });
    const [s, o, n, e] = /\[bbox:([^\]]+)\]/.exec(decodeURIComponent(init.body))![1]!.split(",").map(Number) as [number, number, number, number];
    const corps = JSON.stringify({ osm3s: { timestamp_osm_base: "2026-12-22T03:00:00Z" }, elements: [
      { type: "way", id: Math.round(o * 1000), tags: { highway: "primary" }, geometry: [{ lon: o + 0.001, lat: s + 0.005 }, { lon: e - 0.001, lat: n - 0.005 }] },
    ] });
    return new Response(statut === 200 ? corps : "", { status: statut });
  }) as unknown as TransportOsm & { appels: typeof appels };
  f.appels = appels;
  return f;
}

const FOURNISSEUR = { url: "https://overpass.exemple.test/api/interpreter", budgetJour: 50 };
const T = new Date("2026-12-22T04:00:00Z");
const BLOC = blocAnonymise([-7.3253, 33.7035, -7.3140, 33.7130]).mailles;

describe("GEO-OSM, fournisseur réglé", () => {
  it("n'a aucune valeur par défaut : sans adresse ou sans budget, aucun fournisseur", () => {
    expect(fournisseurOsm({})).toBeNull();
    expect(fournisseurOsm({ OSM_OVERPASS_URL: FOURNISSEUR.url })).toBeNull();
    expect(fournisseurOsm({ OSM_OVERPASS_BUDGET_JOUR: "50" })).toBeNull();
    expect(fournisseurOsm({ OSM_OVERPASS_URL: FOURNISSEUR.url, OSM_OVERPASS_BUDGET_JOUR: "50" })).toEqual({ ...FOURNISSEUR, agent: AGENT_OSM });
  });
  it("refuse le serveur public overpass-api.de et une adresse non https", () => {
    expect(() => fournisseurOsm({ OSM_OVERPASS_URL: "https://overpass-api.de/api/interpreter", OSM_OVERPASS_BUDGET_JOUR: "50" })).toThrow(/exclu/);
    expect(() => fournisseurOsm({ OSM_OVERPASS_URL: "https://lz4.overpass-api.de/api/interpreter", OSM_OVERPASS_BUDGET_JOUR: "50" })).toThrow(/exclu/);
    expect(() => fournisseurOsm({ OSM_OVERPASS_URL: "http://overpass.exemple.test/api", OSM_OVERPASS_BUDGET_JOUR: "50" })).toThrow(/https/);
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
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: null, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(r.etats.every((e) => e.etat === "non-evaluee" && e.motif === MOTIFS_OSM.fournisseurAbsent)).toBe(true);
    expect(r.lues).toHaveLength(0);
  });

  it("lit chaque maille une fois, une requête par maille avec sa seule emprise, puis sert le cache sans requête", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r1 = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(9);
    expect(tr.appels[0]!.headers["User-Agent"]).toBe(AGENT_OSM);
    expect(tr.appels[0]!.url).toBe(FOURNISSEUR.url);
    expect(r1.etats.every((e) => e.etat === "lue" && !e.cache && e.nbObjets === 1)).toBe(true);
    const r2 = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(9);
    expect(r2.etats.every((e) => e.etat === "lue" && e.cache)).toBe(true);
  });

  it("au quota du jour, les mailles restantes sont non évaluées avec le motif", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r = await lireMaillesOsm("bati", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: { ...FOURNISSEUR, budgetJour: 4 }, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(4);
    expect(r.etats.filter((e) => e.motif === MOTIFS_OSM.budget)).toHaveLength(5);
  });

  it("un 429 suspend les requêtes suivantes (recul), sans maille vide", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique(429);
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(1);
    expect(r.etats.every((e) => e.etat === "non-evaluee")).toBe(true);
    expect(r.etats.slice(1).every((e) => e.motif === MOTIFS_OSM.recul)).toBe(true);
  });

  it("une panne rend la maille non évaluée ; une relecture qui échoue garde la maille lue périmée et le dit", async () => {
    const st = stockageMemoire();
    await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    reinitialiserOsm();
    const plusTard = new Date(T.getTime() + 31 * 86_400_000);
    const panne = (async () => { throw new Error("réseau"); }) as TransportOsm;
    const r = await lireMaillesOsm("voirie", BLOC.slice(0, 1), { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: panne, maintenant: () => plusTard });
    expect(r.etats[0]).toMatchObject({ etat: "lue", perimee: true, motif: MOTIFS_OSM.indisponible });
  });

  it("site privé actif : rien n'est lu à la vue, seul le cache est servi", async () => {
    const st = stockageMemoire();
    const tr = transportSynthetique();
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: true, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(r.etats.every((e) => e.motif === MOTIFS_OSM.sitePrive)).toBe(true);
  });

  it("site privé actif et geste explicite : seul le bloc anonymisé entier sort, maille par maille, les mailles en cache ne sortent pas", async () => {
    const st = stockageMemoire();
    await lireMaillesOsm("voirie", BLOC.slice(0, 2), { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const tr = transportSynthetique();
    const partiel = await lireMaillesOsm("voirie", BLOC.slice(0, 5), { mode: "bloc", sitePriveActif: true, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(0);
    expect(partiel.etats.slice(2).every((e) => e.motif === MOTIFS_OSM.sitePrive)).toBe(true);
    const r = await lireMaillesOsm("voirie", BLOC, { mode: "bloc", sitePriveActif: true, stockage: st, fournisseur: FOURNISSEUR, transport: tr, maintenant: () => T });
    expect(tr.appels).toHaveLength(7);
    // Chaque requête ne porte que l'emprise d'une maille du bloc : aucune géométrie ni identifiant de site.
    for (const a of tr.appels) expect(a.body).toMatch(/^data=\[out:json\]\[timeout:60\]\[maxsize:\d+\]\[bbox:[-\d.]+,[-\d.]+,[-\d.]+,[-\d.]+\];way/);
    expect(r.etats.every((e) => e.etat === "lue")).toBe(true);
  });
});

describe("GEO-OSM, route objets-emprise de la Planche", () => {
  beforeEach(() => reinitialiserOsm());
  it("refuse avec les mailles à lire tant qu'une maille de l'emprise manque, puis rend les objets avec highway", async () => {
    const st = stockageMemoire();
    const emprise = [-7.325328, 33.703494, -7.313990, 33.712969] as const;
    const avant = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, await st.lire("voirie", BLOC), 5000, T);
    expect(avant).toMatchObject({ statut: 409, code: "osm-non-evalue" });
    if (avant.statut !== 409) throw new Error();
    expect(avant.message).toContain("-733_3370");
    await lireMaillesOsm("voirie", BLOC, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const autre = blocAnonymise([-7.335, 33.70, -7.334, 33.701]).mailles;
    await lireMaillesOsm("voirie", autre, { mode: "vue", sitePriveActif: false, stockage: st, fournisseur: FOURNISSEUR, transport: transportSynthetique(), maintenant: () => T });
    const tout = [...await st.lire("voirie", BLOC), ...await st.lire("voirie", autre)];
    const apres = reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, tout, 5000, T);
    expect(apres.statut).toBe(200);
    if (apres.statut !== 200) throw new Error();
    const objets = apres.corps["objets"] as { proprietes: Record<string, unknown> }[];
    expect(objets.length).toBeGreaterThan(0);
    expect(objets.every((o) => o.proprietes["highway"] === "primary" && o.proprietes["classe"] === "principale")).toBe(true);
    expect(apres.corps["attribution"]).toBe("© contributeurs OpenStreetMap (ODbL)");
    expect(reponseObjetsEmpriseOsm("voirie", "autre-version", emprise, tout, 5000, T).statut).toBe(404);
    expect(reponseObjetsEmpriseOsm("voirie", "osm-emprise-voirie-lecture", emprise, tout, 0, T).statut).toBe(413);
  });
});
