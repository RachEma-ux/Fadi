import express, { type ErrorRequestHandler } from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  connect: vi.fn(), query: vi.fn(), queryPool: vi.fn(), release: vi.fn(),
}));
vi.mock("../../db/client.js", () => ({ pool: { connect: db.connect, query: db.queryPool } }));

import { contraintesSiteRouter } from "./contraintes-site.js";

const compte = "compte-recette";
const espace = "espace-recette";
const selection = {
  zone: "zone-recette", revision: "7", couche: "couche-recette", version: "version-recette",
  famille: "regles", date: "2024-02-29",
};
const clause = {
  studio05_nature: "clause", document: "Règlement de recette", repere_document: "Article X",
  constat: "Prescription de recette", juridiction: "Périmètre synthétique",
  debut_validite: selection.date, fin_validite: "2024-03-01", non_compensable: true,
};
const debutTransaction = "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY";

const app = express();
app.use("/geodata/api", (req, _res, next) => {
  req.user = { id: compte } as NonNullable<typeof req.user>;
  next();
}, contraintesSiteRouter);
const erreurTest: ErrorRequestHandler = (_erreur, _req, res, _next) => {
  res.status(500).json({ error: "erreur-test" });
};
app.use(erreurTest);

const route = (saisie: object = selection) => request(app).get("/geodata/api/contraintes-site")
  .query(saisie).expect("Cache-Control", "private, no-store");
const ligneCouche = {
  couche_id: selection.couche, version_id: selection.version, etat: "publiee",
  dans_portee: true, consultable: true, plus_recente: false,
  droits: { consultation: "autorise", calcul: "autorise" },
};
const ligneLecture = {
  revision: 7, version: selection.version, source: "source-recette",
  licence: "Licence de recette", attribution: "Producteur de recette",
  objets: [{ code: "01", p: clause, empreinte: "empreinte-de-recette" }],
};
let zones: unknown[];
let couches: unknown[];
let lectures: unknown[];
let echecLecture: boolean;

const lireZone = (sql: string) => sql.includes("SELECT e.id AS espace_id");
const lireCouche = (sql: string) => sql.includes("AS consultable");
const lireObjets = (sql: string) => sql.includes("jsonb_agg");

beforeEach(() => {
  vi.resetAllMocks();
  zones = [{ espace_id: espace }];
  couches = [ligneCouche];
  lectures = [ligneLecture];
  echecLecture = false;
  db.connect.mockResolvedValue({ query: db.query, release: db.release });
  db.query.mockImplementation(async (sql: string) => {
    if (lireZone(sql)) return { rows: zones };
    if (lireCouche(sql)) return { rows: couches };
    if (lireObjets(sql)) {
      if (echecLecture) throw new Error("Lecture indisponible");
      return { rows: lectures };
    }
    if ([debutTransaction, "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
    throw new Error("Requête inattendue");
  });
});

it("lit et restitue une clause tracée dans un seul instantané en lecture seule", async () => {
  const reponse = await route().expect(200);
  expect(reponse.body).toEqual({
    zone: selection.zone, revision: 7, couche: selection.couche, version: selection.version,
    source: ligneLecture.source, licence: ligneLecture.licence, attribution: ligneLecture.attribution,
    date: selection.date, ecartes: 0,
    constats: [{
      code: "01", empreinte: "empreinte-de-recette", nature: "clause", document: clause.document, repere: clause.repere_document,
      constat: clause.constat, juridiction: clause.juridiction, debut: clause.debut_validite,
      fin: clause.fin_validite, scenario: null, nonCompensable: true,
    }],
  });

  expect(db.connect).toHaveBeenCalledTimes(1);
  const appels = db.query.mock.calls;
  expect(appels).toHaveLength(5);
  expect(appels[0]).toEqual([debutTransaction]);
  expect(appels[1]).toEqual([expect.stringMatching(/e\.proprietaire_id = \$1 AND e\.type = 'personnel' AND e\.etat = 'actif'/), [compte, selection.zone]]);
  expect(appels[2]?.[0]).toContain("AS consultable");
  expect(appels[2]?.[0]).toContain("psp.revue_avant");
  expect(appels[2]?.[1]).toEqual([espace, [selection.couche]]);
  expect(appels[3]?.[0]).toContain("v.id = c.version_id AND v.id = $5");
  expect(appels[3]?.[0]).toContain("z.revision = $3");
  expect(appels[3]?.[0]).toContain("v.qualification = 'qualifiee' AND NOT v.synthetique");
  expect(appels[3]?.[0]).toContain("ST_Relate(o.geom, z.geom, '2********')");
  expect(appels[3]?.[0]).toContain("c.proprietes_exposees ? k.key");
  expect(appels[3]?.[1]).toEqual([espace, selection.zone, 7, selection.couche, selection.version, ["clause"], 501]);
  expect(appels[4]).toEqual(["COMMIT"]);
  expect(db.queryPool).not.toHaveBeenCalled();
  expect(db.release).toHaveBeenCalledTimes(1);
});

it("conserve la version historique consultable demandée", async () => {
  couches = [{ ...ligneCouche, plus_recente: true }];
  const reponse = await route().expect(200);
  expect(reponse.body.version).toBe(selection.version);
  expect(db.query.mock.calls.find(([sql]) => lireObjets(sql))?.[1]?.[4]).toBe(selection.version);
});

it.each([
  { version: undefined },
  { version: ["version-recette", "autre"] },
  { date: "2023-02-29" },
  { revision: "01" },
  { couche: " " },
  { zone: "z".repeat(129) },
  { couche: "couche/recette" },
  { famille: "autre" },
  { projectId: "projet" },
])("refuse les paramètres hors contrat avant toute lecture", async (variante) => {
  expect((await route({ ...selection, ...variante }).expect(400)).body.error).toBe("invalid_input");
  expect(db.connect).not.toHaveBeenCalled();
});

it("ne lit aucune source quand la zone n’appartient pas à l’espace actif", async () => {
  zones = [];
  expect((await route().expect(404)).body).toEqual({ error: "not_found", message: "Ressource introuvable." });
  expect(db.query.mock.calls.map(([sql]) => sql)).toEqual([
    debutTransaction, expect.stringMatching(/SELECT e\.id AS espace_id/), "COMMIT",
  ]);
  expect(db.release).toHaveBeenCalledTimes(1);
});

it.each([
  { version_id: "autre-version" },
  { couche_id: "autre-couche" },
  { dans_portee: false },
  { etat: "retiree", plus_recente: true },
  { consultable: false },
  { droits: { consultation: "refuse", calcul: "autorise" } },
  { droits: { consultation: "autorise", calcul: "inconnu" } },
  { droits: { consultation: "autorise", calcul: "refuse" } },
])("répond de façon générique sans lire de constat pour une source indisponible", async (variante) => {
  couches = [{ ...ligneCouche, ...variante }];
  expect((await route().expect(404)).body).toEqual({ error: "not_found", message: "Ressource introuvable." });
  expect(db.query.mock.calls.some(([sql]) => lireObjets(sql))).toBe(false);
});

it("rend introuvable la couche écartée par la qualification SQL", async () => {
  lectures = [];
  expect((await route().expect(404)).body).toEqual({ error: "not_found", message: "Ressource introuvable." });
});

it("retourne le conflit de révision sans exposer de provenance", async () => {
  lectures = [{ ...ligneLecture, revision: 8, objets: [] }];
  expect((await route().expect(409)).body).toEqual({
    error: "revision_modifiee", message: "La révision du périmètre a changé.",
  });
});

it("refuse une extraction bornée au 501e objet au lieu de livrer des résultats partiels", async () => {
  lectures = [{ ...ligneLecture, objets: Array.from({ length: 501 }, (_, i) => ({ code: String(i), p: clause })) }];
  const reponse = await route().expect(422);
  expect(reponse.body.error).toBe("portee_trop_large");
  expect(reponse.body).not.toHaveProperty("constats");
});

it("exige le scénario source pour les risques sans transformer un champ absent en contrainte dure", async () => {
  const risque = { ...clause, studio05_nature: "risque", non_compensable: undefined };
  lectures = [{
    ...ligneLecture,
    objets: [
      { code: "01", p: risque },
      { code: "02", p: { ...risque, scenario_source: "Scénario de recette" } },
    ],
  }];
  const reponse = await route({ ...selection, famille: "eau-risques" }).expect(200);
  expect(reponse.body).toMatchObject({
    ecartes: 1,
    constats: [{ code: "02", nature: "risque", scenario: "Scénario de recette", nonCompensable: null }],
  });
  expect(db.query.mock.calls.find(([sql]) => lireObjets(sql))?.[1]?.[5]).toEqual(["risque", "eau"]);
});

it("rend le résultat vide quand aucune clause n’est applicable à la date", async () => {
  const reponse = await route({ ...selection, date: "2024-03-02" }).expect(200);
  expect(reponse.body).toMatchObject({ constats: [], ecartes: 1, date: "2024-03-02" });
});

it.each(["projection partielle", "projection écartée"] as const)(
  "écarte une fin masquée (%s) et conserve les constats réellement sans fin",
  async (projection) => {
    const { fin_validite, ...clauseSansFin } = clause;
    lectures = [{
      ...ligneLecture,
      objets: [
        { code: "01", p: projection === "projection partielle" ? clauseSansFin : null, motif: "fin_validite_masquee" },
        { code: "02", p: clauseSansFin, motif: null },
        { code: "03", p: { ...clauseSansFin, fin_validite: null }, motif: null },
        { code: "04", p: clause, motif: null },
      ],
    }];
    const reponse = await route({ ...selection, date: "2024-03-02" }).expect(200);
    expect(reponse.body).toMatchObject({
      ecartes: 2,
      motifsEcartes: { fin_validite_masquee: 1 },
      constats: [
        { code: "02", fin: null, nonCompensable: true },
        { code: "03", fin: null, nonCompensable: true },
      ],
    });
    expect(reponse.text).not.toContain(fin_validite);
  },
);

it("annule la transaction et libère sa connexion si le SQL échoue", async () => {
  echecLecture = true;
  await route().expect(500, { error: "erreur-test" });
  expect(db.query).not.toHaveBeenCalledWith("COMMIT");
  expect(db.query).toHaveBeenLastCalledWith("ROLLBACK");
  expect(db.release).toHaveBeenCalledTimes(1);
});

it("compte les motifs d'intégrité sans divulguer les constats écartés ni retirer le constat sain", async () => {
  const p = { ...clause, document: "Document écarté" };
  lectures = [{ ...ligneLecture, privee: true, diagnostics: [], objets: [
    { code: "1", p, preuve: "champ_documentaire_perdu" },
    { code: "2", p, preuve: "texte_documentaire_tronque" },
    { code: "3", p: { ...p, constat: "a".repeat(500) }, preuve: null },
    { code: "4", p: clause, preuve: "intact" },
  ] }];
  const reponse = await route().expect(200);
  expect(reponse.body).toMatchObject({
    ecartes: 3, constats: [{ code: "4", document: clause.document }],
    motifsEcartes: { champ_documentaire_perdu: 1, texte_documentaire_tronque: 1, integrite_non_prouvee: 1 },
  });
  expect(reponse.text).not.toContain(p.document);
  expect(reponse.text).not.toContain("preuve");
  expect(reponse.text).not.toContain("diagnostics");
});
