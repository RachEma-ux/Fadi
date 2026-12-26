/**
 * T12-2 · jeux de contexte : demandes refusées avant toute lecture, filtre de compte, compte d'une couche OpenStreetMap
 * depuis le cache des mailles (sans fournisseur) et droit de gérer les gabarits. Aucune base : la connexion est simulée
 * et ne rend aucune ligne. Les tables (contraintes, cascades, 409 sur révision) sont jouées en base jetable en CI.
 */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COUCHES_OSM_EMPRISE, empriseMaille, LIMITES_LECTURE_EMPRISE, lireFiltreClasse, maillesDeEmprise, reponseObjetsEmpriseOsm, type ObjetOsm } from "@parcours/geodata-model";
import { ficheOsm, type MailleStockee, type StockageOsm } from "../../lib/geodata/osm-emprise.js";

/** Fiche de source livrée (dépôt), lue comme le serveur la lit. */
const FICHE = ficheOsm();

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: { query, connect: vi.fn() }, db: {} }));

const { centreDuJeu, compterObjets, corpsRefusEtatChange, couchesRetirees, decisionImport, jeuxContexteRouter, RefusJeu, saisieDeCorps, verifierGabarit } = await import("./jeux-contexte.js");
const lireFiltreRequete = lireFiltreClasse;

let base = "";
let fermer = () => {};
beforeAll(async () => {
  const serveur = express().use(express.json()).use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: "a" };
    next();
  }).use(jeuxContexteRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  fermer = () => serveur.close();
});
afterAll(() => fermer());
beforeEach(() => {
  query.mockReset();
  query.mockResolvedValue({ rows: [], rowCount: 0 });
});

const envoyer = (methode: string, chemin: string, corps?: unknown) => fetch(`${base}${chemin}`, corps === undefined ? { method: methode }
  : { method: methode, headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

describe("T12-2 · filtre de compte", () => {
  it("lit propriété et valeurs ensemble (paramètre répété), ou aucun filtre ; une virgule reste dans la valeur", () => {
    expect(lireFiltreRequete(undefined, undefined)).toBeNull();
    expect(lireFiltreRequete("highway", ["primary", "secondary"])).toEqual({ propriete: "highway", valeurs: ["primary", "secondary"] });
    expect(lireFiltreRequete("name", "Rue A, nord")).toEqual({ propriete: "name", valeurs: ["Rue A, nord"] });
  });
  it("refuse un filtre incomplet ou trop long", () => {
    expect(lireFiltreRequete("highway", undefined)).toBeUndefined();
    expect(lireFiltreRequete(undefined, "primary")).toBeUndefined();
    expect(lireFiltreRequete(" ", "primary")).toBeUndefined();
    expect(lireFiltreRequete("highway", Array.from({ length: 21 }, (_, i) => `v${i}`))).toBeUndefined();
    expect(lireFiltreRequete("highway", "x".repeat(65))).toBeUndefined();
  });
  it("répète le paramètre `valeurs` dans l'adresse : la route lit chaque valeur entière", async () => {
    const v = COUCHES_OSM_EMPRISE.voirie;
    // Propriété exposée, deux valeurs dont une avec virgule : la demande passe la validation (puis 404/compte selon la base).
    const q = new URLSearchParams([["version", v.versionId], ["bbox", "6.631,46.511,6.638,46.518"], ["propriete", "surface"], ["valeurs", "a, b"], ["valeurs", "c"]]);
    const r = await fetch(`${base}/couches/${v.id}/objets-emprise/compte?${q}`);
    // `surface` n'est pas exposée par la voirie : refus nommé, preuve que le filtre a été lu en entier.
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ champs: ["propriete"] });
  });
});

describe("T12-2 · compte d'une couche OpenStreetMap depuis le cache", () => {
  const voirie = COUCHES_OSM_EMPRISE.voirie;
  const emprise = [6.631, 46.511, 6.638, 46.518] as const;
  const T = new Date("2026-12-22T04:00:00Z");
  const route = (code: string, highway: string): ObjetOsm => ({
    code, geometrie: { type: "LineString", coordinates: [[6.632, 46.512], [6.633, 46.513]] }, proprietes: { highway },
  });
  const stock = (objets: readonly ObjetOsm[], lues = true): StockageOsm & { appels: number } => {
    const s = {
      appels: 0,
      async lire(_c: unknown, mailles: readonly string[]): Promise<MailleStockee[]> {
        s.appels += 1;
        return lues ? mailles.map((m, i) => ({ maille: m, etat: "lue" as const, motif: null, baseOsm: "2026-12-20", lueLe: T.toISOString(),
          tenteeLe: T.toISOString(), ficheEmpreinte: "a".repeat(64), nbObjets: i === 0 ? objets.length : 0, ecartes: 0, objets: i === 0 ? objets : [] })) : [];
      },
      ecrireLue: vi.fn(), ecrireNonEvaluee: vi.fn(), requetesDepuis: vi.fn(), noterRequete: vi.fn(),
    };
    return s as unknown as StockageOsm & { appels: number };
  };

  it("compte les objets, avec et sans filtre, sans base ni fournisseur", async () => {
    expect(maillesDeEmprise(emprise, 16)?.length).toBeGreaterThan(0);
    const s = stock([route("w1", "primary"), route("w2", "residential"), route("w3", "primary")]);
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, null, s, T)).toEqual({ etat: "compte", nombre: 3, auDela: false });
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, { propriete: "highway", valeurs: ["primary"] }, s, T))
      .toEqual({ etat: "compte", nombre: 2, auDela: false });
    expect(query).not.toHaveBeenCalled();
  });
  it("s'arrête à la limite et signale le dépassement", async () => {
    const n = LIMITES_LECTURE_EMPRISE.objetsMax + 1;
    const s = stock(Array.from({ length: n }, (_, i) => route(`w${String(i).padStart(5, "0")}`, "service")));
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, null, s, T))
      .toEqual({ etat: "compte", nombre: LIMITES_LECTURE_EMPRISE.objetsMax, auDela: true });
  });
  it("témoin : au-dessus de la limite sans filtre, en dessous avec ; compté prêt puis lu sans 413 (même filtre, même limite)", async () => {
    const max = LIMITES_LECTURE_EMPRISE.objetsMax;
    const objets = [
      ...Array.from({ length: max }, (_, i) => route(`s${String(i).padStart(5, "0")}`, "service")),
      ...Array.from({ length: 3 }, (_, i) => route(`p${i}`, "primary")),
    ];
    const s = stock(objets);
    const filtre = { propriete: "highway", valeurs: ["primary"] };
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, null, s, T)).toEqual({ etat: "compte", nombre: max, auDela: true });
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, filtre, s, T)).toEqual({ etat: "compte", nombre: 3, auDela: false });
    const stockLu = await s.lire("voirie", maillesDeEmprise(emprise, 16) ?? []);
    expect(reponseObjetsEmpriseOsm("voirie", voirie.versionId, emprise, stockLu, max, T, FICHE).statut).toBe(413);
    const lu = reponseObjetsEmpriseOsm("voirie", voirie.versionId, emprise, stockLu, max, T, FICHE, filtre);
    expect(lu.statut).toBe(200);
    expect(lu.statut === 200 && (lu.corps["objets"] as unknown[]).length).toBe(3);
  });
  it("rend « non évalué » quand une maille n'est pas lue, jamais zéro", async () => {
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, null, stock([], false), T))
      .toEqual({ etat: "non-evalue", motif: "maille-non-lue", zones: maillesDeEmprise(emprise, 16)!.map(empriseMaille) });
  });
  it("refuse une propriété non exposée et une autre version (même 404)", async () => {
    const s = stock([route("w1", "primary")]);
    expect(await compterObjets("a", voirie.id, voirie.versionId, emprise, { propriete: "surface", valeurs: ["asphalt"] }, s, T)).toBe("filtre-refuse");
    expect(await compterObjets("a", voirie.id, "autre-version", emprise, null, s, T)).toBeNull();
  });
});

describe("T12-2 · demandes refusées avant toute lecture", () => {
  it("compte : version, emprise et filtre contrôlés (400)", async () => {
    for (const q of ["", "?version=v", "?bbox=0,0,0.001,0.001", "?version=v&bbox=0,0,1,1", "?version=v&bbox=0,0,0.001,0.001&autre=1",
      "?version=v&bbox=0,0,0.001,0.001&propriete=highway", "?version=v&bbox=0,0,0.001,0.001&valeurs=primary"]) {
      expect((await fetch(`${base}/couches/c1/objets-emprise/compte${q}`)).status, q).toBe(400);
    }
    expect(query).not.toHaveBeenCalled();
  });
  it("compte : propriété non exposée par une couche OpenStreetMap (400)", async () => {
    const v = COUCHES_OSM_EMPRISE.voirie;
    const r = await fetch(`${base}/couches/${v.id}/objets-emprise/compte?version=${v.versionId}&bbox=6.631,46.511,6.638,46.518&propriete=surface&valeurs=asphalt`);
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ champs: ["propriete"] });
  });
  it("jeux : révision attendue obligatoire, saisie invalide refusée, identifiant illisible = 404", async () => {
    const id = "01941f2a-7c00-7abc-8def-0123456789ab";
    expect((await envoyer("PUT", `/contexte/jeux/${id}`, { nom: "x" })).status).toBe(400);
    expect((await envoyer("PUT", `/contexte/jeux/${id}`, { revisionAttendue: 0 })).status).toBe(400);
    // Identifiant qui n'est pas un UUID : 404 avant toute requête (colonne uuid).
    expect((await envoyer("PUT", "/contexte/jeux/j1", { revisionAttendue: 1 })).status).toBe(404);
    expect((await envoyer("GET", "/contexte/jeux/j1/etat")).status).toBe(404);
    const r = await envoyer("POST", "/contexte/jeux", { nom: "Voirie", gabaritId: null, centre: { repere: "cadastral", longitude: 6.6, latitude: 46.5 },
      origineCentre: "vue", coteM: 300, couches: [] });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ motifs: ["saisie-invalide"] });
    expect((await envoyer("GET", "/contexte/jeux/j%201")).status).toBe(404);
    expect((await envoyer("DELETE", "/contexte/jeux/j%201")).status).toBe(404);
    expect(query).not.toHaveBeenCalled();
  });
  it("PUT accepte ce que GET rend : champs de lecture ignorés, identifiant du corps contrôlé", async () => {
    const id = "01941f2a-7c00-7abc-8def-0123456789ab";
    expect(saisieDeCorps({ id, revision: 3, sitePrive: true, modifieLe: "2026-12-22", nom: "Voirie" }, id)).toEqual({ ok: true, saisie: { nom: "Voirie" } });
    expect(saisieDeCorps({ nom: "Voirie" }, id)).toEqual({ ok: true, saisie: { nom: "Voirie" } });
    // T12-7 : les noms de couches retirées sont un champ de lecture ; un nom n'est jamais pris de l'écran.
    expect(saisieDeCorps({ id, nom: "Voirie", couchesRetirees: [{ coucheId: "c", titreEnregistre: "X" }] }, id)).toEqual({ ok: true, saisie: { nom: "Voirie" } });
    expect(saisieDeCorps({ id: "01941f2a-7c00-7abc-8def-0123456789ac", nom: "Voirie" }, id)).toEqual({ ok: false });
    const r = await envoyer("PUT", `/contexte/jeux/${id}`, { revisionAttendue: 1, id: "01941f2a-7c00-7abc-8def-0123456789ac" });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ champs: ["id"] });
    expect(query).not.toHaveBeenCalled();
  });
  it("T12-7 : nom enregistré rendu pour une couche vraiment retirée seulement, jamais pour une couche encore publiée", async () => {
    const titres = new Map([["c-retiree@v1", "Routes 2025"], ["c-publiee@v1", "Bâti"], ["osm-emprise-voirie@ancienne", "Voirie OSM"]]);
    query.mockResolvedValueOnce({ rows: [{ id: "c-publiee", version_id: "v1" }], rowCount: 1 });
    const r = await couchesRetirees([
      { coucheId: "c-retiree", versionId: "v1" }, { coucheId: "c-publiee", versionId: "v1" }, { coucheId: "c-sans-nom", versionId: "v1" },
      { coucheId: "osm-emprise-voirie", versionId: "ancienne" }, { coucheId: "osm-emprise-bati", versionId: COUCHES_OSM_EMPRISE.bati.versionId },
    ], titres);
    expect([...r]).toEqual([["c-retiree", "Routes 2025"], ["osm-emprise-voirie", "Voirie OSM"]]);
    // Une seule lecture, sur les couches du catalogue qui ont un nom enregistré, versions publiées seulement.
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]![0]).toMatch(/v\.etat = 'publiee'/);
    expect(query.mock.calls[0]![1]).toEqual([["c-retiree", "c-publiee"]]);
    // Sans nom enregistré (jeu d'avant T12-7) : rien, sans lecture.
    query.mockClear();
    expect((await couchesRetirees([{ coucheId: "c-retiree", versionId: "v1" }], new Map())).size).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });
  it("jeux : côté au-delà de la limite du serveur refusé avec son motif", async () => {
    const r = await envoyer("POST", "/contexte/jeux", { nom: "Trop grand", gabaritId: null, centre: { repere: "geographic", longitude: 6.6, latitude: 46.5 },
      origineCentre: "vue", coteM: 50_000, couches: [] });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ motifs: ["cote-au-dela-de-la-limite"] });
  });
  it("gabarits : écriture refusée sans la capacité de les gérer (403, journalisée)", async () => {
    for (const [m, c] of [["POST", "/contexte/gabarits"], ["PUT", "/contexte/gabarits/g1"]] as const) {
      query.mockClear();
      const r = await envoyer(m, c, { nom: "Voirie" });
      expect(r.status, c).toBe(403);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("geodata_journal"))).toBe(true);
    }
  });
  it("T12-4 · gabarits lus sans la capacité : actifs seulement, ni archivés ni nombre de jeux", async () => {
    const r = await envoyer("GET", "/contexte/gabarits");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ gabarits: [], administrateur: false });
    expect(query.mock.calls.some(([sql]) => String(sql).includes("GROUP BY gabarit_id"))).toBe(false);
    expect(query.mock.calls.find(([sql]) => String(sql).includes("FROM geodata_gabarits_contexte"))?.[1]).toEqual([false]);
  });
});

describe("T12-2 · gabarit revalidé sous verrou", () => {
  const G = "01941f2a-7c00-7abc-8def-0123456789aa";
  const ligne = (etat: string, coteMax: number) => ({ id: G, nom: "Voirie", description: "", couches: [{ propriete: "highway", geometrie: "ligne", plafond: 500 }],
    cote_defaut_m: Math.min(600, coteMax), cote_max_m: coteMax, etat, revision: 2 });
  const ex = (rows: unknown[]) => ({ query: vi.fn().mockResolvedValue({ rows, rowCount: rows.length }) });
  const jeu = { nom: "J", gabaritId: G, centre: { repere: "geographic" as const, longitude: 6.6, latitude: 46.5 }, origineCentre: "vue" as const, coteM: 800, zoneId: null, couches: [] };
  const motifs = async (p: Promise<void>) => p.then(() => null, (e: unknown) => (e instanceof RefusJeu ? e.motifs : e));

  it("relit le gabarit en entier sous FOR SHARE ; introuvable ou archivé (nouveau rattachement) refusé", async () => {
    const e = ex([]);
    expect(await motifs(verifierGabarit(e as never, jeu, undefined))).toEqual(["gabarit-introuvable"]);
    expect(String(e.query.mock.calls[0]![0])).toMatch(/FOR SHARE/);
    expect(await motifs(verifierGabarit(ex([ligne("archive", 1000)]) as never, jeu, undefined))).toEqual(["gabarit-archive"]);
    expect(await motifs(verifierGabarit(ex([ligne("archive", 1000)]) as never, jeu, "01941f2a-7c00-7abc-8def-0123456789ab"))).toEqual(["gabarit-archive"]);
  });
  it("un jeu qui désignait déjà le gabarit archivé reste enregistrable ; un côté maximal abaissé entre-temps est vu", async () => {
    expect(await motifs(verifierGabarit(ex([ligne("archive", 1000)]) as never, jeu, G))).toBeNull();
    expect(await motifs(verifierGabarit(ex([ligne("actif", 700)]) as never, jeu, undefined))).toEqual(["cote-au-dela-du-gabarit"]);
    expect(await motifs(verifierGabarit(ex([]) as never, { ...jeu, gabaritId: null }, undefined))).toBeNull();
  });
});

describe("T12-2 · centre d'un jeu et lien à son site (règle R1)", () => {
  const C = { longitude: 6.6325, latitude: 46.5195 };
  const jeu = { nom: "J", gabaritId: null, centre: { repere: "geographic" as const, ...C }, origineCentre: "site" as const, coteM: 600, zoneId: null, couches: [] };
  const lien = { siteId: "A", centreSite: C };
  const site = { id: "B", centre: { longitude: 6.70, latitude: 46.60 } };
  it("origine « site » : le centre vient du site actif ; un centre envoyé différent est refusé", () => {
    expect(centreDuJeu({ ...jeu, centre: { ...jeu.centre, ...site.centre } }, null, site)).toEqual({ ok: true, centre: site.centre, lien: { siteId: "B", centreSite: site.centre } });
    expect(centreDuJeu(jeu, null, site)).toEqual({ ok: false, motif: "site-change" });
    expect(centreDuJeu(jeu, null, null)).toEqual({ ok: false, motif: "site-introuvable" });
  });
  it("centre non déplacé : lien gardé et centre d'origine réécrit, quelle que soit l'origine envoyée", () => {
    expect(centreDuJeu(jeu, lien, site)).toEqual({ ok: true, centre: C, lien });
    expect(centreDuJeu({ ...jeu, origineCentre: "vue" }, lien, null)).toEqual({ ok: true, centre: C, lien });
    const petit = { ...jeu, origineCentre: "vue" as const, centre: { ...jeu.centre, longitude: 6.63250004 } };
    expect(centreDuJeu(petit, lien, null)).toEqual({ ok: true, centre: C, lien });
  });
  it("vrai déplacement : lien coupé en « vue », refusé en « site » si le centre n'est pas celui du site actif", () => {
    const loin = { ...jeu, origineCentre: "vue" as const, centre: { ...jeu.centre, longitude: 6.64 } };
    expect(centreDuJeu(loin, lien, null)).toEqual({ ok: true, centre: loin.centre, lien: { siteId: null, centreSite: null } });
    expect(centreDuJeu({ ...loin, origineCentre: "site" }, lien, site)).toEqual({ ok: false, motif: "site-change" });
  });
  it("recentrage sur le même site dont la géométrie a changé : le nouveau centre et le nouveau centre d'origine sont retenus", () => {
    const A2 = { id: "A", centre: { longitude: 6.6335, latitude: 46.5205 } };
    const r = centreDuJeu({ ...jeu, centre: { ...jeu.centre, ...A2.centre } }, lien, A2);
    expect(r).toEqual({ ok: true, centre: A2.centre, lien: { siteId: "A", centreSite: A2.centre } });
  });
  it("comparé au centre d'origine et non à la dernière valeur : des petits pas successifs finissent par couper", () => {
    const pas = (lon: number) => ({ ...jeu, origineCentre: "vue" as const, centre: { ...jeu.centre, longitude: lon } });
    expect(centreDuJeu(pas(6.63250008), lien, null)).toEqual({ ok: true, centre: C, lien });
    expect(centreDuJeu(pas(6.63250016), lien, null)).toMatchObject({ lien: { siteId: null } });
  });
});

describe("T12-5 · import par Studio 05", () => {
  const k = (coucheId: string) => ({ coucheId, versionId: `${coucheId}-v`, plafond: 10 });
  const prete = { etat: "prete", disponibles: 3, retenus: 3, plafond: 10 } as const;
  const depasse = { etat: "depassement", disponibles: 12, retenus: 0, plafond: 10, gestes: ["reduire-cote", "filtrer-classe"] } as const;
  const non = { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 10, motif: "maille-non-lue" } as const;
  const couches = [k("a"), k("b"), k("c")];
  const etats = new Map<string, typeof prete | typeof depasse | typeof non>([["a", prete], ["b", depasse], ["c", non]]);
  const d = (...ids: string[]) => ids.map((id) => ({ coucheId: id, versionId: `${id}-v` }));
  it("couches prêtes : rendues dans l'ordre du jeu", () => {
    expect(decisionImport(d("a"), couches, etats)).toEqual({ ok: true, couches: [k("a")] });
    expect(decisionImport(d("a"), couches, new Map([["a", prete], ["c", prete]]))).toEqual({ ok: true, couches: [k("a")] });
    expect(decisionImport(d("c", "a"), couches, new Map([["a", prete], ["c", prete]]))).toEqual({ ok: true, couches: [k("a"), k("c")] });
  });
  it("une seule couche qui n'est plus prête : 409, rien n'est importé, la couche est nommée", () => {
    expect(decisionImport(d("a", "b"), couches, etats)).toEqual({ ok: false, statut: 409, motif: "etat-change", coucheIds: ["b"] });
    expect(decisionImport(d("c"), couches, etats)).toEqual({ ok: false, statut: 409, motif: "etat-change", coucheIds: ["c"] });
    expect(decisionImport(d("a"), couches, new Map())).toEqual({ ok: false, statut: 409, motif: "etat-change", coucheIds: ["a"] });
  });
  it("couche hors jeu, autre version ou demandée deux fois : 400", () => {
    expect(decisionImport(d("z"), couches, etats)).toMatchObject({ statut: 400, motif: "couche-hors-jeu" });
    expect(decisionImport([{ coucheId: "a", versionId: "autre" }], couches, etats)).toMatchObject({ statut: 400, motif: "couche-hors-jeu" });
    expect(decisionImport(d("a", "a"), couches, etats)).toMatchObject({ statut: 400, motif: "couche-en-double" });
  });
  it("demande d'import contrôlée avant toute lecture (400), identifiant illisible = 404", async () => {
    const id = "01941f2a-7c00-7abc-8def-0123456789ab";
    for (const corps of [{}, { revisionAttendue: 1 }, { revisionAttendue: 1, couches: [] }, { revisionAttendue: 0, couches: d("a") },
      { revisionAttendue: 1, couches: d("a"), objets: true }]) {
      expect((await envoyer("POST", `/contexte/jeux/${id}/import`, corps)).status, JSON.stringify(corps)).toBe(400);
    }
    expect((await envoyer("POST", "/contexte/jeux/j1/import", { revisionAttendue: 1, couches: d("a") })).status).toBe(404);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("refus d'import 409 « etat-change » (revue E-27 T12-5, P2)", () => {
  it("garde l'attribution OSM de la fiche dans le corps du refus, comme dans l'état", () => {
    const attributionOsm = { attribution: "Attribution lue dans la fiche", liens: { copyright: "https://exemple.test/c", correction: "https://exemple.test/r" } };
    const corps = corpsRefusEtatChange(["osm:voirie"], 3, { couches: [], resume: { pretes: 0 }, attributionOsm });
    expect(corps).toEqual({ coucheIds: ["osm:voirie"], revision: 3, couches: [], resume: { pretes: 0 }, attributionOsm });
  });
  it("sans couche OSM au jeu, l'attribution reste nulle (aucune valeur de repli)", () => {
    expect(corpsRefusEtatChange([], 1, { couches: [], resume: null, attributionOsm: null }).attributionOsm).toBeNull();
  });
});
