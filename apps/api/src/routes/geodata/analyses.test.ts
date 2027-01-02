import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ statistique: vi.fn(), query: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: {} }));
vi.mock("../../lib/geodata/statistiques-territoriales.js", () => ({ statistiqueTerritoriale: db.statistique }));
vi.mock("../../lib/geodata/acces.js", async (original) => ({
  ...await original<object>(), espacePersonnel: async () => ({ id: "espace-test" }),
  transaction: async (f: (c: unknown) => unknown) => f({ query: db.query }),
}));
import { compresser } from "../../lib/geodata/raster.js";
import { analysesRouter, resultatBarometre } from "./analyses.js";
const app = express();
app.use(express.json(), (req, _res, next) => { req.user = { id: "test" } as NonNullable<typeof req.user>; next(); }, analysesRouter);
const sha = "a".repeat(64);
const entree = { version: "v1", couche: "c1", code: "01", indicateur: null, empreinte: sha, periode: "RGPH 2024" };
const zone = { versionId: "v1", coucheId: "c1", code: "01" };
const libre = { incomplet: false, sansContour: null };
beforeEach(() => {
  vi.resetAllMocks();
  db.query.mockResolvedValue({ rows: [{ rang: 0, version: "v1", licence: "Licence lue", attribution: "Attribution lue", nom: "Commune", niveau: "commune" }] });
});

it("G08 : rend la surface dans la forme commune, avec sa source et la portée de l'unité entière", async () => {
  db.statistique.mockResolvedValue({ operation: "surface-m2", entrees: [entree], mesure: { valeur: 1234.5, motifAbsence: null }, unite: "m²", operandes: [], contour: { incomplet: false, sansContour: null }, cause: null });
  db.query.mockResolvedValueOnce({ rows: [{ rang: 0, version: "v1", licence: "Licence lue", attribution: "Attribution lue", nom: "Commune", niveau: "commune" }] })
    .mockResolvedValueOnce({ rows: [{ version: "v1", nom: "Titre lu", edition: "Édition lue", publiee_le: new Date("2026-12-01T00:00:00Z") }] });
  const r = (await request(app).post("/analyses-territoire/statistiques").send({ operation: "surface-m2", zone }).expect(200)).body;
  expect(r).toMatchObject({ forme: "geodata.analyse/1", analyse: "statistiques", mention: null, methode: { id: "g08.surface-m2", version: "1" },
    portee: { genre: "territoire", code: "01", nom: "Commune", niveau: "commune" } });
  expect(r.rubriques).toEqual([{ id: "surface-m2", etat: "évalué", valeur: 1234.5, unite: "m²", motif: null, manques: [],
    sources: [{ nom: "Titre lu", edition: "Édition lue", publieeLe: "2026-12-01T00:00:00.000Z", version: "v1", empreinte: sha, periode: "RGPH 2024", licence: "Licence lue", attribution: "Attribution lue" }] }]);
  expect(db.statistique.mock.calls[0]?.[1]).toBe("espace-test");
});

it("G08 : une mesure absente est « non évalué » avec son motif, jamais zéro", async () => {
  const absente = { valeur: null, motifAbsence: "hors-couverture" };
  db.statistique.mockResolvedValue({ operation: "densite-km2", entrees: [entree], mesure: absente, unite: null, contour: { incomplet: true, sansContour: 3 }, cause: null,
    operandes: [{ mesure: { valeur: 5000, motifAbsence: null }, unite: "habitants", rang: 0, contour: { incomplet: true, sansContour: 3 } },
      { mesure: absente, unite: "km²", rang: 0, contour: { incomplet: true, sansContour: 3 } }] });
  const r = (await request(app).post("/analyses-territoire/statistiques").send({ operation: "densite-km2", zone: { ...zone, indicateurId: "i1" } }).expect(200)).body;
  expect(r.rubriques[0]).toMatchObject({ etat: "non évalué", valeur: null, sources: [] });
  // Zone partielle dite, avec le nombre d'entités sans contour publié par la source.
  expect(r.rubriques[0].motif).toBe("Contour incomplet : 3 entités publiées sans contour ; la valeur publiée pour l'unité ne décrit pas son seul contour disponible.");
  expect(r.rubriques.slice(1).map((x: { id: string; etat: string; valeur: unknown; unite: string }) => [x.id, x.etat, x.valeur, x.unite]))
    .toEqual([["numerateur", "évalué", 5000, "habitants"], ["denominateur", "non évalué", null, "km²"]]);
});

it("G08 : numérateur et dénominateur écrits avec leur source et leur période ; le secret statistique de la source est dit", async () => {
  const reference = { ...entree, version: "v2", periode: "RGPH 2014" };
  db.statistique.mockResolvedValue({ operation: "evolution-pourcent", entrees: [entree, reference], mesure: { valeur: 12.5, motifAbsence: null }, unite: "%", contour: { incomplet: false, sansContour: null }, cause: null,
    operandes: [{ mesure: { valeur: 4500, motifAbsence: null }, unite: "habitants", rang: 0, contour: libre }, { mesure: { valeur: 4000, motifAbsence: null }, unite: "habitants", rang: 1, contour: libre }] });
  db.query.mockResolvedValue({ rows: [] });
  const r = (await request(app).post("/analyses-territoire/statistiques").send({ operation: "evolution-pourcent", zone: { ...zone, indicateurId: "i1" }, reference: { ...zone, versionId: "v2", indicateurId: "i2" } }).expect(200)).body;
  expect(r.rubriques.map((x: { id: string; valeur: unknown; sources: { periode: string }[] }) => [x.id, x.valeur, x.sources.map((s) => s.periode)]))
    .toEqual([["evolution-pourcent", 12.5, ["RGPH 2024", "RGPH 2014"]], ["numerateur", 4500, ["RGPH 2024"]], ["denominateur", 4000, ["RGPH 2014"]]]);
  const secret = { valeur: null, motifAbsence: "secret-statistique" };
  db.statistique.mockResolvedValue({ operation: "ratio", entrees: [entree, entree], mesure: secret, unite: "1", contour: { incomplet: false, sansContour: null }, cause: null,
    operandes: [{ mesure: secret, unite: "ménages", rang: 0, contour: libre }, { mesure: { valeur: 10, motifAbsence: null }, unite: "ménages", rang: 1, contour: libre }] });
  const s = (await request(app).post("/analyses-territoire/statistiques").send({ operation: "ratio", zone: { ...zone, indicateurId: "i1" }, reference: { ...zone, indicateurId: "i2" } }).expect(200)).body;
  expect([s.rubriques[0].motif, s.rubriques[1].motif, s.rubriques[1].valeur]).toEqual(["Valeur couverte par le secret statistique de la source : non diffusée.",
    "Valeur couverte par le secret statistique de la source : non diffusée.", null]);
});

it("G08 : une référence absente ou interdite répond 404 sans distinction, une demande mal formée 400", async () => {
  db.statistique.mockResolvedValue(null);
  await request(app).post("/analyses-territoire/statistiques").send({ operation: "surface-m2", zone }).expect(404);
  await request(app).post("/analyses-territoire/statistiques").send({ operation: "ratio", zone: { ...zone, indicateurId: "i" } }).expect(400);
  await request(app).post("/analyses-territoire/statistiques").send({ operation: "surface-m2", zone, espaceId: "autre" }).expect(400);
  expect(db.statistique).toHaveBeenCalledTimes(1);
});

it("G13 : climat entièrement « non évalué », pièces rattachées à leur source, pluie citée en contexte seulement", async () => {
  const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", commercial: "autorise" };
  db.query.mockResolvedValueOnce({ rows: [{ version: "pluie", libelle: "2024", periode: "2024" }] }) // édition unique
    .mockResolvedValueOnce({ rows: [] }) // registre
    .mockResolvedValueOnce({ rows: [{ cle: "chirps", version: "pluie", edition: "2024", periode: "2024", resolution: "0,05°",
      couverture: "Maroc", licence: "Licence lue", attribution: "Attribution lue", droits, empreinte: sha }] })
    .mockResolvedValueOnce({ rows: [{ id: "MA-DGM", nom: "Observations lues au registre" }] }) // noms en clair
    .mockResolvedValueOnce({ rows: [{ version: "pluie", nom: "Pluie lue", edition: "2024", publiee_le: null }] }); // citation
  const r = (await request(app).get("/analyses-territoire/climat").expect(200)).body;
  expect(r).toMatchObject({ forme: "geodata.analyse/1", analyse: "climat", mention: null, methode: null, portee: null });
  expect(r.rubriques.map((x: { id: string }) => x.id)).toEqual(["profils", "utci", "ilots"]);
  for (const x of r.rubriques) expect(x).toMatchObject({ etat: "non évalué", valeur: null });
  expect(r.rubriques[0].sources).toEqual([{ nom: "Pluie lue", edition: "2024", publieeLe: "", version: "pluie", empreinte: sha, periode: "2024", licence: "Licence lue", attribution: "Attribution lue" }]);
  expect(r.rubriques[0].manques).toContain("GL-CHIRPS : Fiche active et archive du registre vérifiée");
  expect(r.rubriques[0].manques).toContain("Observations lues au registre : Fiche active et archive du registre vérifiée");
  expect(r.rubriques[0].manques.join()).not.toMatch(/MA-DGM/);
  expect(r.rubriques[1].sources).toEqual([]);
  expect(db.query.mock.calls[2]?.[1]).toEqual(["chirps-mar-precipitations-2024", "pluie"]);
});

it("G13 : deux éditions candidates ne sont jamais départagées", async () => {
  db.query.mockResolvedValueOnce({ rows: [{ version: "a", libelle: "A", periode: "2023" }, { version: "b", libelle: "B", periode: "2024" }] }).mockResolvedValue({ rows: [] });
  const r = (await request(app).get("/analyses-territoire/climat").expect(200)).body;
  expect(db.query.mock.calls[2]?.[1]).toEqual(["chirps-mar-precipitations-2024", null]);
  expect(r.rubriques[0].sources).toEqual([]);
});

it("G12 : vent « non évalué » sur ses trois rubriques, pièces de DGM et ERA5 rattachées, aucune source inventée", async () => {
  db.query.mockResolvedValue({ rows: [] });
  const r = (await request(app).get("/analyses-territoire/vent").expect(200)).body;
  expect(r).toMatchObject({ analyse: "vent", mention: null, methode: null, portee: null });
  expect(r.rubriques.map((x: { id: string }) => x.id)).toEqual(["rose-des-vents", "zones-exposees", "simulation-lbm-cfd"]);
  for (const x of r.rubriques) expect(x).toMatchObject({ etat: "non évalué", valeur: null, sources: [] });
  expect(r.rubriques[0].manques.join()).toMatch(/fichier d’archive absent/);
  expect(r.rubriques[1].manques).toContain("MA-DGM : Fiche active du registre et archive à empreinte vérifiée");
  expect(r.rubriques[2].manques).toContain("Maillage");
});

it("G15 : mobilité « non évalué » (réseau, horaires), chaque source candidate dit ce qui lui manque", async () => {
  db.query.mockResolvedValueOnce({ rows: [{ id: "GL-OSM", empreinte: sha, statut: "actif", couverture: "Maroc", droits: {} }] })
    .mockResolvedValueOnce({ rows: [] });
  const r = (await request(app).get("/analyses-territoire/mobilite").expect(200)).body;
  expect(r).toMatchObject({ analyse: "mobilite", methode: null, portee: null });
  expect(r.rubriques.map((x: { id: string }) => x.id)).toEqual(["reseau", "horaires"]);
  for (const x of r.rubriques) expect(x).toMatchObject({ etat: "non évalué", valeur: null, sources: [] });
  expect(r.rubriques[0].manques).toEqual(["MA-ROAD : Fiche active et archive vérifiable manquantes",
    "GL-OSM : Version de mobilité et droits par usage à qualifier"]);
  expect(r.rubriques[1].manques).toHaveLength(3);
});

const raster = { version: "wc", couche: "couche-wc", empreinte: sha, periode: "2021", attribution: "Attribution lue", licence: "Licence lue", precision: "10 m",
  largeur: 2, hauteur: 1, ouest: 0, sud: 0, est: 2, nord: 1, nodata: -1, valeurs: compresser(Float32Array.of(1, -1)),
  classes: [{ valeur: 1, libelle: "Classe lue en base" }] };

const objet = () => db.query.mockResolvedValueOnce({ rows: [{ version_id: "v1" }] }).mockResolvedValueOnce({ rows: [{ lon: 0.5, lat: 0.5 }] });
const env = (corps: object) => request(app).post("/analyses-territoire/environnement").send(corps);

it("G16 : environnement toujours « non réglementaire », classe au point intérieur de l'objet désigné, lue dans la seule édition qualifiée", async () => {
  objet();
  db.query.mockResolvedValueOnce({ rows: [{ version: "wc", libelle: "WorldCover", periode: "2021" }] }).mockResolvedValueOnce({ rows: [raster] })
    .mockResolvedValueOnce({ rows: [raster] }) // la grille figée, lue à part
    .mockResolvedValueOnce({ rows: [{ version: "wc", nom: "Titre lu", edition: "Édition lue", publiee_le: new Date("2026-12-01T00:00:00Z") }] });
  const r = (await env({ zone }).expect(200)).body;
  expect(r).toMatchObject({ analyse: "environnement", mention: "non réglementaire", methode: { id: "g16.classe-au-point", version: "1" },
    portee: { genre: "point", lon: 0.5, lat: 0.5 } });
  expect(r.rubriques.map((x: { id: string }) => x.id)).toEqual(["bruit", "risques", "couverture-vegetale", "occupation-sol"]);
  expect(r.rubriques[3]).toEqual({ id: "occupation-sol", etat: "évalué", valeur: "Classe lue en base", unite: null, motif: null, manques: [],
    sources: [{ nom: "Titre lu", edition: "Édition lue", publieeLe: "2026-12-01T00:00:00.000Z", version: "wc", empreinte: sha, periode: "2021", licence: "Licence lue", attribution: "Attribution lue" }] });
  for (const x of r.rubriques.slice(0, 3)) expect(x).toMatchObject({ etat: "non évalué", valeur: null });
  expect(db.query.mock.calls[0]?.[1]).toEqual(["espace-test", "c1"]);
  expect(db.query.mock.calls[1]?.[1]).toEqual(["c1", "01"]);
  expect(db.query.mock.calls[3]?.[1]).toEqual(["wc"]);
  expect(db.query.mock.calls[4]?.[1]).toEqual(["couche-wc"]);
});

it("G16 : sans édition, plusieurs éditions ou une édition hors liste, chaque cas a son motif et la mention reste", async () => {
  objet(); db.query.mockResolvedValue({ rows: [] });
  let r = (await env({ zone }).expect(200)).body;
  expect(r).toMatchObject({ mention: "non réglementaire", methode: null });
  expect(r.rubriques.every((x: { etat: string }) => x.etat === "non évalué")).toBe(true);
  expect(r.rubriques[3].motif).toBe("Aucune édition publiée et qualifiée.");
  vi.resetAllMocks(); objet();
  db.query.mockResolvedValueOnce({ rows: [{ version: "a", libelle: "A", periode: "2020" }, { version: "b", libelle: "B", periode: "2021" }] }).mockResolvedValue({ rows: [] });
  r = (await env({ zone }).expect(200)).body;
  expect(r.rubriques[3].motif).toBe("Plusieurs éditions publiées : choisissez-en une.");
  vi.resetAllMocks(); objet();
  db.query.mockResolvedValueOnce({ rows: [{ version: "a", libelle: "A", periode: "2020" }] }).mockResolvedValue({ rows: [] });
  r = (await env({ zone, version: "z" }).expect(200)).body;
  expect(r.rubriques[3].motif).toBe("Édition demandée absente des éditions publiées et qualifiées.");
});

it("G16 : l'objet est désigné par son code ; objet absent ou couche non consultable : 404 ; demande mal formée : 400", async () => {
  await env({ zone: { ...zone, lon: 1, lat: 1 } }).expect(400);
  await env({ lon: 1, lat: 1 }).expect(400);
  await env({ zone, espaceId: "autre" }).expect(400);
  expect(db.query).not.toHaveBeenCalled();
  db.query.mockResolvedValueOnce({ rows: [] });
  await env({ zone }).expect(404);
  db.query.mockResolvedValueOnce({ rows: [{ version_id: "autre" }] });
  await env({ zone }).expect(404);
  db.query.mockResolvedValueOnce({ rows: [{ version_id: "v1" }] }).mockResolvedValueOnce({ rows: [] });
  await env({ zone }).expect(404);
  await request(app).get("/analyses-territoire/environnement?lon=1&lat=1").expect(404);
});

it("G24 : sans édition qualifiée, le baromètre est « non évalué » ; les autres sources gardent statut et prochaine action", async () => {
  db.query.mockResolvedValueOnce({ rows: [] }) // édition
    .mockResolvedValueOnce({ rows: [] }) // lecture du baromètre
    .mockResolvedValueOnce({ rows: [{ cle: "dgi-referentiel", produit: "referentiel-fiscal", statut: "bloquee", motif: "Droits non établis", prochaine_action: "Demander la licence" },
      { cle: "indice", produit: "indice", statut: "candidate", motif: null, prochaine_action: null }] });
  const r = (await request(app).get("/analyses-territoire/barometre").expect(200)).body;
  expect(r).toMatchObject({ analyse: "barometre", mention: null, methode: null, portee: null });
  expect(r.rubriques).toEqual([
    { id: "barometre", etat: "non évalué", valeur: null, unite: null, motif: "Aucune édition publiée et qualifiée.", manques: [], sources: [] },
    { id: "source:dgi-referentiel", etat: "non évalué", valeur: null, unite: null, motif: "Droits non établis", manques: ["Demander la licence"], sources: [] },
    { id: "source:indice", etat: "non évalué", valeur: null, unite: null, motif: "Statut du registre : candidate", manques: [], sources: [] },
  ]);
  expect(db.query.mock.calls[1]?.[1]).toEqual(["feenway-barometre", ""]);
});

it("G24 : deux éditions publiées ne sont jamais départagées, le motif demande d'en choisir une", async () => {
  db.query.mockResolvedValueOnce({ rows: [{ version: "a", libelle: "A", periode: "2025" }, { version: "b", libelle: "B", periode: "2026" }] })
    .mockResolvedValue({ rows: [] });
  const r = (await request(app).get("/analyses-territoire/barometre").expect(200)).body;
  expect(r.rubriques[0]).toMatchObject({ id: "barometre", etat: "non évalué", valeur: null, motif: "Plusieurs éditions publiées : choisissez-en une." });
  expect(db.query.mock.calls[1]?.[1]).toEqual(["feenway-barometre", ""]);
});

it("G24 : une édition qualifiée est citée avec licence et attribution lues, sans prix inventé", () => {
  const b = { etat: "qualifie", nature: "prix affichés", produit: "agregat-publie", source: "feenway-barometre", version: "vb", empreinte: sha,
    empreinteAnnexe: sha, attribution: "Attribution lue", licence: "Licence lue", revueAvant: "2027-01-01", lignes: [{}, {}] } as unknown as Parameters<typeof resultatBarometre>[0];
  const r = resultatBarometre(b, []);
  expect(r.methode).toEqual({ id: "g24.lecture-barometre", version: "1" });
  expect(r.rubriques).toEqual([{ id: "barometre", etat: "évalué", valeur: 2, unite: "lignes publiées", motif: null, manques: [],
    sources: [{ nom: "", edition: null, publieeLe: "", version: "vb", empreinte: sha, periode: null, licence: "Licence lue", attribution: "Attribution lue" }] }]);
});

it("éditions au choix : liste avec période ; une édition choisie hors liste n'est jamais lue", async () => {
  db.query.mockResolvedValueOnce({ rows: [{ version: "a", libelle: "Édition A", periode: "2023" }, { version: "b", libelle: "Édition B", periode: null }] });
  expect((await request(app).get("/analyses-territoire/climat/editions").expect(200)).body).toEqual({ editions: [
    { version: "a", libelle: "Édition A", periode: "2023" }, { version: "b", libelle: "Édition B", periode: null }] });
  expect((await request(app).get("/analyses-territoire/vent/editions").expect(200)).body).toEqual({ editions: [] });
  db.query.mockResolvedValueOnce({ rows: [{ version: "a" }, { version: "b" }] }).mockResolvedValue({ rows: [] });
  await request(app).get("/analyses-territoire/climat?version=b").expect(200);
  expect(db.query.mock.calls[3]?.[1]).toEqual(["chirps-mar-precipitations-2024", "b"]);
  db.query.mockReset();
  db.query.mockResolvedValueOnce({ rows: [{ version: "a" }] }).mockResolvedValue({ rows: [] });
  await request(app).get("/analyses-territoire/climat?version=z").expect(200);
  expect(db.query.mock.calls[2]?.[1]).toEqual(["chirps-mar-precipitations-2024", null]);
});
