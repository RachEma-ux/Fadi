import { beforeEach, describe, expect, it, vi } from "vitest";
/**
 * « Mettre à jour » depuis la Planche (IP-2), routes réelles, base simulée en mémoire : import par lots, Planche modifiée,
 * aperçu, application, désaccord qui ne revient pas, annulation, variante dérivée, refus et confidentialité.
 */
const planches = vi.hoisted(() => ({ lignes: [] as Record<string, unknown>[] }));
vi.mock("../db/client.js", async () => ({
  db: (await import("../testing/studio-base-simulee.js")).baseSimulee(),
  pool: { query: vi.fn(async (_sql: string, [compte, id]: [string, string?]) => ({ rows: planches.lignes.filter((l) => l["proprietaire_id"] === compte && (id === undefined || l["id"] === id)) })) },
}));
vi.mock("../middleware/require-auth.js", async () => (await import("../testing/studio-base-simulee.js")).authSimulee());
vi.mock("../lib/owned-project.js", async (original) => (await import("../testing/studio-base-simulee.js")).accesSimule(await original<typeof import("../lib/owned-project.js")>()));
vi.mock("../lib/step-rows.js", () => ({ lockProject: vi.fn(async () => undefined) }));
vi.mock("../lib/atelier-exact.js", () => ({ TYPE_CREER_EXACT: "solideExact.creer", revaliderSolidesExacts: vi.fn() }));
vi.mock("../lib/atelier-events.js", () => ({ EVENEMENT_COMMANDE_VALIDEE: "atelier.commande.validee", enregistrerEvenement: vi.fn() }));
vi.mock("../lib/atelier-modele.js", () => ({ chargerModele: vi.fn(), creerModeleVide: vi.fn(), persisterDifferentiel: vi.fn() }));
vi.mock("../lib/atelier-refexterne.js", () => ({ controlerRattachements: vi.fn() }));

import express from "express";
import request from "supertest";
import { STUDIO_CONTRACT, type StudioCommand } from "@parcours/atelier-model";
import { ajouterNiveau, ajouterScenes, creerGroupeDepuisFaces, marquerSiteImporte, modeleVide, poserBaie, poserMurs, v3, type Modele } from "@parcours/sandbox-planche-model";
import { studioRevisions } from "../db/schema.js";
import { banc, initialiserProjet, type Acteur } from "../testing/studio-base-simulee.js";
import { STUDIO_CONTRAT_ENTETE } from "../lib/studio-contrats.js";
import * as CONTRATS_PLANCHES from "./planches-studio.js";
import { studioRouter } from "./studio.js";

const app = express();
app.use(express.json({ limit: "20mb" }));
app.use("/projects/:projectId/studio", studioRouter);
app.use("/studio/api/planches", CONTRATS_PLANCHES.planchesStudioRouter);
const S = "/projects/p/studio/studies/s", P = "/studio/api/planches";
const contrats = Object.values(CONTRATS_PLANCHES).flatMap((c) => ("reponse" in c ? [c] : []));
const appel = async (m: "get" | "post", url: string, corps?: unknown, acteur: Acteur = "proprietaire") => {
  const q = request(app)[m](url).set("x-acteur", acteur), r = await (corps === undefined ? q : q.send(corps as object));
  // Chaque réponse d'une lecture ou d'une mise à jour de Planche suit le contrat versionné que sa route annonce.
  if (url.startsWith(P) && r.status === 200) {
    const contrat = contrats.find((c) => c.id === r.headers[STUDIO_CONTRAT_ENTETE.toLowerCase()]);
    expect(contrat?.reponse?.safeParse(r.body).error, `${m} ${url} : ${contrat?.id}`).toBeUndefined();
    expect(contrat).toBeDefined();
  }
  return r;
};
type Ok<T> = Extract<T, { ok: true }>;
const oui = <T extends { ok: boolean }>(r: T): Ok<T> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Ok<T>; };

/** Deux murs, une porte de `largeur` ; `murs` : murs de plus. Dessin synthétique. */
function maison(largeur: number, murs = 0): Modele {
  const m = oui(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 })).modele, o = { epaisseur: 0.2, hauteur: 3, reference: "axe" } as const;
  const a = oui(poserMurs(m, [[v3(0, 0, 0), v3(8, 0, 0)], [v3(0, 9, 0), v3(8, 9, 0)]], o));
  const b = oui(poserBaie(a.modele, a.ids[0]!, { genre: "porte", distance: 1, largeur, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
  return murs ? oui(poserMurs(b, Array.from({ length: murs }, (_, i) => [v3(0, 20 + 3 * i, 0), v3(5, 20 + 3 * i, 0)]), o)).modele : b;
}
let compteId = "";
/** Même identité d'objets d'une version à l'autre : seule la porte change de largeur. */
function publier(version: number, modele: Modele) { planches.lignes = [{ id: "maison", proprietaire_id: compteId, nom: "Maison", version, modifie_le: new Date(Date.UTC(2026, 11, 22, 6, version)), modele }]; }
const elargir = (m: Modele, largeur: number): Modele => ({ ...m, annotations: { ...m.annotations!, murs: Object.fromEntries(Object.entries(m.annotations!.murs!).map(([k, w]) => [k, w.baies?.length ? { ...w, baies: w.baies.map((b) => ({ ...b, largeur })) } : w])) } });

let n = 0;
const lire = async (variant = "v") => (await appel("get", `${S}/variants/${variant}`)).body;
async function envoyer(commands: StudioCommand[], variant = "v") {
  const r = await appel("post", `${S}/variants/${variant}/commands`, { contractVersion: STUDIO_CONTRACT, requestId: `q-${++n}`, baseRevisionId: (await lire(variant)).revision.id, commands });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}
async function importer(lots = 2, envoyes = lots, coches = false) {
  const r = (await appel("get", `${P}/maison/import`)).body;
  const source = { toolId: "studio.source.declarer", params: { id: "source-1", type: "source", format: "planche", versionFormat: r.convertisseur, nomFichier: "Maison", empreinteSha256: r.empreinteSha256, recuLe: "2026-12-22T06:30:00.000Z", auteur: null, uniteLue: "m", uniteRetenue: "m", facteur: 1, repereSource: null, transformation: "identite", restrictions: null, objets: r.objets, planche: { id: "maison", version: r.planche.version, enregistreeLe: r.planche.enregistreeLe, convertisseur: r.convertisseur } } };
  // Un trait de Studio précède l'import dans le même lot : il ne fait pas partie de la copie.
  const l = [{ toolId: "studio.dessin.ligne", params: { id: "avant", type: "line", start: { x: 0, y: -3 }, end: { x: 1, y: -3 } } }, ...r.commandes, ...(coches ? r.aVerifier.commandes : []), source] as StudioCommand[];
  const taille = Math.ceil(l.length / lots);
  for (let i = 0; i < Math.min(l.length, envoyes * taille); i += taille) await envoyer(l.slice(i, i + taille));
}
const portee = (variantId = "v") => ({ projectId: "p", studyId: "s", variantId });
const aVoir = async (variantId = "v", acteur: Acteur = "proprietaire") => (await appel("get", `${P}/mises-a-jour?${new URLSearchParams(portee(variantId))}`, undefined, acteur));
const apercu = (prendre: string[] = [], variantId = "v", acteur: Acteur = "proprietaire") => appel("post", `${P}/maison/mise-a-jour/apercu`, { ...portee(variantId), prendre }, acteur);
const appliquer = (a: { baseRevisionId: string; empreinte: string }, prendre: string[] = [], variantId = "v", acteur: Acteur = "proprietaire") =>
  appel("post", `${P}/maison/mise-a-jour`, { ...portee(variantId), prendre, requestId: `maj-${++n}`, baseRevisionId: a.baseRevisionId, empreinte: a.empreinte }, acteur);
const porteDe = (d: { architecture: { id: string; type: string; width?: number }[] }) => d.architecture.find((x) => x.type === "opening")!;
async function retrecir(width: number, variant = "v") { await envoyer([{ toolId: "studio.architecture.modifier", params: { ...porteDe((await lire(variant)).revision.document), width } } as StudioCommand], variant); }

beforeEach(async () => {
  initialiserProjet();
  compteId = (banc.lignes.get(studioRevisions)![0] as { authorId: string }).authorId;
  publier(1, maison(0.9));
});

describe("Mettre à jour une variante depuis sa Planche", () => {
  it("rien à proposer tant que la Planche n'est pas plus récente ; ensuite, à son propriétaire seulement", async () => {
    await importer();
    expect((await aVoir()).body).toEqual({ planches: [] });
    publier(2, elargir(maison(0.9), 1.1));
    expect((await aVoir()).body.planches).toMatchObject([{ id: "maison", version: 2 }]);
    for (const acteur of ["editeur", "lecteur"] as Acteur[]) {
      expect((await aVoir("v", acteur)).body).toEqual({ planches: [] });
      expect((await apercu([], "v", acteur)).status).toBe(404);
      expect((await appliquer({ baseRevisionId: "r1", empreinte: "0".repeat(64) }, [], "v", acteur)).status).toBe(404);
    }
  });

  it("import interrompu : « Terminer » ajoute ce qui manque sans doublon, garde Studio et pose la « Source » ; proposé au propriétaire seul", async () => {
    publier(1, maison(0.9, 4));
    await importer(4);
    const direct = (await lire()).revision.document;
    initialiserProjet();
    compteId = (banc.lignes.get(studioRevisions)![0] as { authorId: string }).authorId;
    publier(1, maison(0.9, 4));
    await importer(4, 2);
    const partiel = (await lire()).revision.document;
    expect(partiel.sources ?? []).toEqual([]);
    expect(partiel.architecture.length).toBeLessThan(direct.architecture.length);
    expect(porteDe(partiel)).toBeDefined();
    await retrecir(0.8);
    expect((await aVoir()).body.planches).toEqual([expect.objectContaining({ id: "maison", nom: "Maison", interrompu: true })]);
    expect((await aVoir("v", "editeur")).body).toEqual({ planches: [] });
    const a = (await apercu()).body;
    expect(a).toMatchObject({ copieLe: null, convertisseurChange: false, desaccords: [] });
    const r = await appliquer(a);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const fini = (await lire()).revision.document, ids = (d: { architecture: { id: string }[]; layers?: { id: string }[]; niveaux?: { id: string }[] }) => [d.architecture, d.layers ?? [], d.niveaux ?? []].map((l) => l.map((x) => x.id).sort());
    expect(ids(fini)).toEqual(ids(direct));
    expect(porteDe(fini).width).toBe(0.8);
    expect(fini.sources).toMatchObject([{ format: "planche", planche: { id: "maison", version: 1 }, objets: direct.sources[0].objets }]);
    expect((await aVoir()).body).toEqual({ planches: [] });
    // La suite se compare comme après un import ordinaire.
    publier(2, elargir(maison(0.9, 4), 1.1));
    expect((await apercu()).body.desaccords).toMatchObject([{ propriete: { nom: "width", studio: 0.8, planche: 1.1 } }]);
  });

  it("import en plusieurs lots : la largeur changée dans la Planche suit, le trait de Studio reste ; la source est datée de nouveau, l'annulation rend l'ancienne", async () => {
    await importer(4);
    const m = maison(0.9);
    publier(2, elargir(m, 1.1));
    const a = (await apercu()).body;
    expect(a).toMatchObject({ planche: { nom: "Maison", version: 2 }, copieLe: "2026-12-22T06:30:00.000Z", canWrite: true, convertisseurChange: false, plancheChangee: true, desaccords: [] });
    expect(a.suivra).toMatchObject([{ type: "porte", etat: "modifie", proprietes: [{ nom: "width", studio: 0.9, planche: 1.1 }] }]);
    expect(a.reste).toMatchObject([{ cle: "objects:a", etat: "ajoute" }, { cle: "objects:avant", etat: "ajoute" }]);
    expect(a).not.toHaveProperty("document");
    const r = await appliquer(a);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.fusion).toMatchObject({ type: "planche", version: 2, desaccords: 0 });
    expect(r.body.fusion).not.toHaveProperty("copie");
    const lu = (await lire()).revision;
    expect(porteDe(lu.document).width).toBe(1.1);
    expect(lu.document.sources).toMatchObject([{ id: "source-1", planche: { version: 2 } }]);
    expect((await aVoir()).body).toEqual({ planches: [] });
    expect((await appel("post", `${S}/variants/v/fusion/annulation`, { requestId: "annule", revisionId: lu.id })).status).toBe(200);
    expect(porteDe((await lire()).revision.document).width).toBe(0.9);
    expect((await aVoir()).body.planches).toHaveLength(1);
    expect((await apercu()).body.suivra).toHaveLength(1);
  });

  it("désaccord : Studio gardé, et il ne revient ni à Planche égale, ni quand la Planche change ailleurs ; il revient si elle change là", async () => {
    await importer();
    const m = maison(0.9);
    await retrecir(0.8);
    publier(2, elargir(m, 1.1));
    const a = (await apercu()).body;
    expect(a.desaccords).toMatchObject([{ genre: "propriete", propriete: { nom: "width", studio: 0.8, planche: 1.1 }, prendre: false }]);
    expect((await appliquer(a)).status).toBe(200);
    expect(porteDe((await lire()).revision.document).width).toBe(0.8);
    expect((await apercu()).body).toMatchObject({ plancheChangee: false, desaccords: [], suivra: [] });
    const plus = elargir(maison(0.9, 1), 1.1);
    publier(3, plus);
    const b = (await apercu()).body;
    expect(b.desaccords).toEqual([]);
    expect(b.suivra.some((x: { type: string; etat: string }) => x.type === "wall" && x.etat === "ajoute")).toBe(true);
    expect((await appliquer(b)).status).toBe(200);
    publier(4, elargir(plus, 1.2));
    const c = (await apercu()).body;
    expect(c.desaccords).toMatchObject([{ propriete: { studio: 0.8, planche: 1.2 } }]);
    const ids = c.desaccords[0].ids;
    expect((await appliquer(c, ids)).body).toMatchObject({ error: "apercu_perime" });
    expect((await appliquer((await apercu(ids)).body, ids)).status).toBe(200);
    expect(porteDe((await lire()).revision.document).width).toBe(1.2);
  });

  it("variante dérivée : la copie se retrouve dans la variante d'origine ; copie indépendante : rien n'est proposé", async () => {
    await importer();
    const rev = (await lire()).revision.id;
    const deriver = async (mode?: "copie") => (await appel("post", `${S}/variants`, { name: `B${mode ?? ""}`, fromVariantId: "v", fromRevisionId: rev, ...(mode ? { mode } : {}) })).body.variant.id as string;
    const b = await deriver(), c = await deriver("copie");
    publier(2, elargir(maison(0.9), 1.1));
    expect((await aVoir(b)).body.planches).toHaveLength(1);
    expect((await appliquer((await apercu([], b)).body, [], b)).status).toBe(200);
    expect(porteDe((await lire(b)).revision.document).width).toBe(1.1);
    expect(porteDe((await lire()).revision.document).width).toBe(0.9);
    expect((await aVoir(c)).body).toEqual({ planches: [] });
    expect((await apercu([], c)).body).toEqual({ error: "copie_introuvable" });
  });

  it("volumes sans classe d'un dessin qui a contenu un site : un volume déjà copié reste suivi, un nouveau reste dans la Planche et il est compté", async () => {
    const banc = (m: Modele, nom: string, x: number) => creerGroupeDepuisFaces(m, [[[v3(x, 1, 0), v3(x + 1, 1, 0), v3(x + 1, 2, 0)]]], { nom, tolerance: 1e-6 }).modele;
    const formes = async () => (await lire()).revision.document.subdivisions ?? [];
    const un = marquerSiteImporte(banc(maison(0.9), "Banc", 1));
    publier(1, un);
    // Coché à l'import : le volume est suivi ; un second, dessiné ensuite, ne passe pas.
    await importer(2, 2, true);
    expect(await formes()).toHaveLength(1);
    publier(2, elargir(banc(un, "Bassin", 4), 1.1));
    const a = (await apercu()).body;
    expect(a).toMatchObject({ nonCopies: { nombre: 1, volumes: 1 }, desaccords: [], suivra: [{ type: "porte", etat: "modifie" }] });
    expect(a.suivra).toHaveLength(1);
    expect(JSON.stringify(a)).not.toContain("Bassin");
    expect((await appliquer(a)).status).toBe(200);
    expect(await formes()).toHaveLength(1);
    // La copie suivante garde le suivi ; retiré de la Planche, le volume copié est retiré de la variante.
    publier(3, marquerSiteImporte(elargir(maison(0.9), 1.1)));
    const b = (await apercu()).body;
    expect(b).toMatchObject({ nonCopies: { nombre: 0, volumes: 0 }, suivra: [{ etat: "supprime" }] });
    expect((await appliquer(b)).status).toBe(200);
    expect(await formes()).toEqual([]);
  });

  it("volume copié avant l'import d'un site : il reste suivi ; laissé décoché : il reste dans la Planche", async () => {
    const avec = creerGroupeDepuisFaces(maison(0.9), [[[v3(1, 1, 0), v3(2, 1, 0), v3(2, 2, 0)]]], { nom: "Banc", tolerance: 1e-6 }).modele;
    publier(1, avec);
    await importer();
    publier(2, marquerSiteImporte(avec));
    expect((await apercu()).body).toMatchObject({ nonCopies: { nombre: 0, volumes: 0 }, suivra: [], plancheChangee: false });
    initialiserProjet();
    publier(1, marquerSiteImporte(avec));
    await importer();
    publier(2, marquerSiteImporte(elargir(avec, 1.1)));
    expect((await apercu()).body).toMatchObject({ nonCopies: { nombre: 2, volumes: 1 }, suivra: [{ type: "porte" }] });
  });

  it("scène et volume copiés, puis un niveau neuf : le volume l'emporte avec lui ; un autre niveau reste dans la Planche, et la scène suivie ne le cite pas", async () => {
    const g = creerGroupeDepuisFaces(maison(0.9), [[[v3(1, 1, 0), v3(2, 1, 0), v3(2, 2, 0)]]], { nom: "Banc", tolerance: 1e-6 });
    const un = marquerSiteImporte(ajouterScenes(g.modele, [{ nom: "Entrée", position: v3(5, -5, 2), cible: v3(2, 1, 1), champDeVision: 40, projection: "perspective" }]).modele);
    publier(1, un);
    await importer(1, 1, true);
    const combles = oui(ajouterNiveau(un, { nom: "Combles", altitude: 6, hauteur: 3 })), cave = oui(ajouterNiveau(combles.modele, { nom: "Cave", altitude: -3, hauteur: 3 })).modele;
    publier(2, { ...cave, racine: { ...cave.racine, occurrences: { ...cave.racine.occurrences, [g.occurrence]: { ...cave.racine.occurrences[g.occurrence]!, niveau: combles.id } } } });
    const a = (await apercu()).body;
    expect(a).toMatchObject({ nonCopies: { nombre: 1, volumes: 0 }, desaccords: [] });
    expect(JSON.stringify(a)).not.toContain("Cave");
    expect((await appliquer(a)).status).toBe(200);
    const doc = (await lire()).revision.document, calque = (nom: string) => doc.layers.find((l: { name: string }) => l.name === nom)?.id;
    expect(doc.niveaux.map((n: { nom: string }) => n.nom).sort()).toEqual(["Combles", "Rez"]);
    expect(doc.subdivisions[0].layerId).toBe(calque("Combles"));
    expect(doc.scenes[0].visibleLayers).toEqual(expect.arrayContaining([calque("Rez"), calque("Combles")]));
    expect(doc.scenes[0].visibleLayers.every((x: string) => x === "default" || doc.layers.some((l: { id: string }) => l.id === x))).toBe(true);
  });

  it("variante ou Planche changée depuis l'aperçu : refus, rien n'est écrit", async () => {
    await importer();
    publier(2, elargir(maison(0.9), 1.1));
    const a = (await apercu()).body;
    publier(3, elargir(maison(0.9), 1.3));
    expect((await appliquer(a)).body).toEqual({ error: "apercu_perime" });
    await retrecir(0.7);
    const avant = (await lire()).revision.id;
    expect((await appliquer(a)).body).toMatchObject({ error: "stale_revision" });
    expect((await lire()).revision.id).toBe(avant);
    planches.lignes = [];
    expect((await apercu()).status).toBe(404);
  });
});
