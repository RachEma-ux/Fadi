import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { entreesCanoniques, representationDuResultat, resultatDepuisRatio } from "@parcours/domain-model";

// Pilote SQL simulé : la suite sur base (DB-3) est dans geodata.test.ts (ASP-L15b).
const pilote = vi.hoisted(() => ({ query: vi.fn(), calcul: vi.fn(), couche: vi.fn() }));
vi.mock("../db/client.js", () => ({
  pool: { query: pilote.query, connect: async () => ({ query: pilote.query, release: () => undefined }) },
}));
vi.mock("../middleware/require-auth.js", () => ({
  requireAuth: (req: express.Request, res: express.Response, next: express.NextFunction) =>
    req.user ? next() : void res.sendStatus(401),
}));
vi.mock("./geodata/ratio-spatial.js", () => ({ calculerRatioSpatial: pilote.calcul }));
vi.mock("./geodata/consultation.js", () => ({ coucheConsultable: pilote.couche }));
import { empreinteEntrees, studio05ResultatsRouter } from "./analyse-sites-resultats.js";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  const user = req.get("x-test-user");
  if (user) req.user = { id: user } as NonNullable<typeof req.user>;
  next();
});
app.use(studio05ResultatsRouter);

const requeteId = "7f9c2b1e-3d4a-4b5c-8d6e-9f0a1b2c3d4e";
const empreinte = "c".repeat(64);
const corps = { requeteId, zone: { id: "z1", revision: 2 }, couche: { id: "c1", version: "v1", empreinte }, vue: "plan" };
const cle = empreinteEntrees(entreesCanoniques({ zone: corps.zone, couche: corps.couche }));
const mesure = { etat: "mesure", numerateurM2: 66, denominateurM2: 96, nonClasseM2: 30, pourcentage: 68.75 };

// Révision 3, courante, qui retient la zone z1 révision 2 comme zone d'étude.
const configurationRetenue = (zone = { id: "z1", revision: "2" }, role = "zone-etude") =>
  ({ schema: "studio05-brouillon/2", contexteSite: { perimetres: [{ role, geometrie: zone }] } });
const etudeRetenue = { tete: 3, configuration: configurationRetenue() };

type Reponse = { rows: unknown[] };
function base(regles: [string, unknown[]][] = []) {
  pilote.query.mockImplementation(async (sql: string): Promise<Reponse> => {
    for (const [motif, rows] of regles) if (sql.includes(motif)) return { rows };
    if (sql.includes("FROM studio05_etudes e") && sql.includes("JOIN studio05_etudes_versions")) return { rows: [etudeRetenue] };
    if (sql.includes("INSERT INTO studio05_resultats")) return { rows: [{ id: "x" }] };
    return { rows: [] };
  });
}
const sqls = () => pilote.query.mock.calls.map(([sql]) => String(sql));

beforeEach(() => {
  vi.resetAllMocks();
  pilote.calcul.mockResolvedValue({ statut: 200, valeur: { resultat: mesure } });
});

describe("POST /:id/versions/:revision/resultats", () => {
  it("refuse une valeur envoyée par le client et un chemin invalide avant toute lecture", async () => {
    await request(app).post("/1/versions/1/resultats").set("x-test-user", "a").send({ ...corps, pourcentage: 99 }).expect(400);
    await request(app).post("/1/versions/1/resultats").set("x-test-user", "a")
      .send({ ...corps, couche: { ...corps.couche, empreinte: "x" } }).expect(400);
    await request(app).post("/abc/versions/1/resultats").set("x-test-user", "a").send(corps).expect(404);
    await request(app).post("/1/versions/0/resultats").set("x-test-user", "a").send(corps).expect(404);
    await request(app).post("/1/versions/1/resultats").send(corps).expect(401);
    expect(pilote.query).not.toHaveBeenCalled();
  });

  it("rend 404 pour l'étude d'un autre compte sans calculer", async () => {
    pilote.query.mockResolvedValue({ rows: [] });
    await request(app).post("/1/versions/1/resultats").set("x-test-user", "b").send(corps).expect(404);
    expect(pilote.calcul).not.toHaveBeenCalled();
  });

  it("recalcule, écrit un résultat figé révision 1 et sa représentation", async () => {
    base();
    const { body } = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(201);
    expect(pilote.calcul).toHaveBeenCalledWith(expect.anything(), "a",
      { zoneId: "z1", revisionZone: 2, coucheId: "c1", versionId: "v1", empreinte });
    expect(body.resultat).toMatchObject({
      format: "studio.analysis-result/1", definition: { id: "7", revision: "3" }, executionId: requeteId,
      empreinteEntrees: cle, sources: [{ id: "v1", revision: empreinte }], couverture: null, qualite: "mesure",
    });
    expect(body.resultat.resultat.revision).toBe("1");
    expect(body.resultat.valeurs[0]).toEqual({ grandeur: "pourcentage", valeur: 68.75, unite: "%" });
    expect(body.representation).toMatchObject({ format: "studio.representation/1", resultats: [body.resultat.resultat], vue: "plan" });
    const ecritures = pilote.query.mock.calls.filter(([sql]) => String(sql).includes("INSERT INTO"));
    expect(ecritures).toHaveLength(2);
    expect(ecritures[0]![1]).toEqual(expect.arrayContaining(["7", 3, requeteId, "z1", 2, "c1", "v1", empreinte, cle]));
    expect(sqls()[0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ");
    expect(sqls()).not.toContain("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    expect(sqls().at(-1)).toBe("COMMIT");
  });

  it("rejoue la même requête sans recalcul, et refuse la même requête sur d'autres entrées", async () => {
    const ligne = { id: "r", revision: 3, requete_id: requeteId, empreinte_entrees: cle, resultat: { format: "x" }, representation: null };
    base([["r.requete_id = $2", [ligne]]]);
    const { body } = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(200);
    expect(body.resultat).toEqual({ format: "x" });
    expect(pilote.calcul).not.toHaveBeenCalled();
    await request(app).post("/7/versions/3/resultats").set("x-test-user", "a")
      .send({ ...corps, zone: { id: "z1", revision: 3 } }).expect(409);
    await request(app).post("/7/versions/4/resultats").set("x-test-user", "a").send(corps).expect(409);
  });

  it("n'enregistre que dans la révision courante, sur une zone retenue par elle (revue L15, P3-4 et P3-5)", async () => {
    const essai = async (ligne: unknown, code: string) => {
      vi.resetAllMocks();
      base([["FOR SHARE OF e", [ligne]]]);
      const { body } = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(409);
      expect(body.error).toBe(code);
      expect(pilote.calcul).not.toHaveBeenCalled();
      expect(sqls().some(sql => sql.includes("INSERT INTO"))).toBe(false);
    };
    await essai({ tete: 4, configuration: configurationRetenue() }, "revision_conflict");
    await essai({ tete: 3, configuration: configurationRetenue({ id: "z1", revision: "3" }) }, "zone_outside_study");
    await essai({ tete: 3, configuration: configurationRetenue({ id: "z9", revision: "2" }) }, "zone_outside_study");
    await essai({ tete: 3, configuration: configurationRetenue(undefined, "parcelle-juridique") }, "zone_outside_study");
    await essai({ tete: 3, configuration: { schema: "studio05-brouillon/1" } }, "zone_outside_study");
    // Le contexte et la comparaison sont aussi des zones retenues.
    vi.resetAllMocks();
    pilote.calcul.mockResolvedValue({ statut: 200, valeur: { resultat: mesure } });
    base([["FOR SHARE OF e", [{ tete: 3, configuration: configurationRetenue(undefined, "comparaison") }]]]);
    await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(201);
    expect(sqls().find(sql => sql.includes("FOR SHARE OF e"))).toBeDefined();
  });

  it("rend le résultat existant quand les mêmes entrées sont déjà mesurées dans la révision", async () => {
    const ligne = { id: "r", revision: 3, requete_id: "autre", empreinte_entrees: cle, resultat: { format: "y" }, representation: null };
    base([["INSERT INTO studio05_resultats", []], ["r.empreinte_entrees = $3", [ligne]]]);
    const { body } = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(200);
    expect(body.resultat).toEqual({ format: "y" });
    expect(sqls().some(sql => sql.includes("INSERT INTO studio05_representations"))).toBe(false);
  });

  it("rejoue une fois une transaction refusée pour sérialisation (envoi concurrent), pas les autres erreurs", async () => {
    const ligne = { id: "r", revision: 3, requete_id: requeteId, empreinte_entrees: cle, resultat: { format: "c" }, representation: null };
    let essais = 0;
    pilote.query.mockImplementation(async (sql: string) => {
      if (sql.includes("JOIN studio05_etudes_versions")) return { rows: [etudeRetenue] };
      if (sql.includes("r.requete_id = $2")) return { rows: essais > 0 ? [ligne] : [] };
      if (sql.includes("INSERT INTO studio05_resultats")) {
        essais++;
        throw Object.assign(new Error("could not serialize access due to concurrent update"), { code: "40001" });
      }
      return { rows: [] };
    });
    const { body } = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(200);
    expect(body.resultat).toEqual({ format: "c" });
    expect(essais).toBe(1);
    expect(sqls().filter(sql => sql === "ROLLBACK")).toHaveLength(1);
    // Le nouvel essai ouvre sa propre transaction, au même niveau d'isolement.
    expect(sqls().filter(sql => sql === "BEGIN ISOLATION LEVEL REPEATABLE READ")).toHaveLength(2);

    pilote.query.mockReset();
    pilote.query.mockImplementation(async (sql: string) => {
      if (sql.includes("JOIN studio05_etudes_versions")) return { rows: [etudeRetenue] };
      if (sql.includes("INSERT INTO studio05_resultats")) throw Object.assign(new Error("autre"), { code: "40001" });
      return { rows: [] };
    });
    app.use(((_e, _req, res, _next) => void res.sendStatus(500)) as express.ErrorRequestHandler);
    await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(500);
    expect(sqls().filter(sql => sql.includes("INSERT INTO studio05_resultats"))).toHaveLength(2);
  });

  it("code SQL masqué (pool DB-3) : rejoue seulement si la même requête a été enregistrée entre-temps", async () => {
    const ligne = { id: "r", revision: 3, requete_id: requeteId, empreinte_entrees: cle, resultat: { format: "m" }, representation: null };
    app.use(((_e, _req, res, _next) => void res.sendStatus(500)) as express.ErrorRequestHandler);
    const masquee = () => Object.assign(new Error("Test database refused: QUERY_FAILED"), { code: "QUERY_FAILED" });
    for (const enregistreeAilleurs of [false, true]) {
      pilote.query.mockReset();
      let essais = 0;
      pilote.query.mockImplementation(async (sql: string) => {
        if (sql.includes("JOIN studio05_etudes_versions")) return { rows: [etudeRetenue] };
        if (sql.includes("SELECT 1 FROM studio05_resultats")) return { rows: enregistreeAilleurs ? [{ "?column?": 1 }] : [] };
        if (sql.includes("r.requete_id = $2")) return { rows: essais > 0 ? [ligne] : [] };
        if (sql.includes("INSERT INTO studio05_resultats")) { essais++; throw masquee(); }
        return { rows: [] };
      });
      const reponse = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps);
      const inserts = sqls().filter(sql => sql.includes("INSERT INTO studio05_resultats")).length;
      if (enregistreeAilleurs) {
        expect([reponse.status, reponse.body.resultat, inserts]).toEqual([200, { format: "m" }, 1]);
      } else {
        expect([reponse.status, inserts]).toEqual([500, 1]);
      }
    }
  });

  it("n'écrit rien quand la mesure est refusée ou indisponible", async () => {
    for (const [calcul, statut, code] of [
      [{ statut: 404 }, 404, "not_found"],
      [{ statut: 403, motif: "m" }, 403, "usage_refuse"],
      [{ statut: 409, motif: "m" }, 409, "revision_conflict"],
      [{ statut: 422, motif: "m" }, 422, "source_incompatible"],
      [{ statut: 200, valeur: { resultat: { etat: "indisponible", motif: "denominateur" } } }, 409, "result_unavailable"],
    ] as const) {
      pilote.query.mockReset();
      base();
      pilote.calcul.mockResolvedValueOnce(calcul);
      const { body } = await request(app).post("/7/versions/3/resultats").set("x-test-user", "a").send(corps).expect(statut);
      expect(body.error).toBe(code);
      expect(sqls().some(sql => sql.includes("INSERT INTO"))).toBe(false);
    }
  });
});

describe("GET /:id/resultats/:resultatId", () => {
  it("rend la ligne figée du propriétaire et 404 sinon", async () => {
    const id = "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b";
    pilote.query.mockImplementation(async (_sql: string, args: unknown[]) =>
      ({ rows: args[2] === "a" ? [{ id, revision: 3, resultat: { format: "z" }, representation: null }] : [] }));
    const { body } = await request(app).get("/7/resultats/" + id).set("x-test-user", "a").expect(200);
    expect(body).toEqual({ resultat: { format: "z" }, representation: null, revisionEtude: 3 });
    await request(app).get("/7/resultats/" + id).set("x-test-user", "b").expect(404);
    await request(app).get("/7/resultats/pas-un-uuid").set("x-test-user", "a").expect(404);
    expect(pilote.query.mock.calls.every(([sql]) => String(sql).includes("e.utilisateur_id = $3"))).toBe(true);
  });
});

describe("POST /:id/resultats/relecture", () => {
  const resultatId = "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b";
  const resultat = resultatDepuisRatio({
    resultatId, etude: { id: "7", revision: "3" }, executionId: requeteId, empreinteEntrees: cle,
    entrees: { zone: corps.zone, couche: corps.couche }, mesure: { ...mesure, etat: "mesure" }, limites: [],
  });
  const representation = representationDuResultat(resultat, "rep-1", "plan");
  const carte = { resultat: resultat.resultat, representation: representation.representation };
  const ligne = { id: resultatId, zone_id: "z1", zone_revision: 2, couche_id: "c1", version_id: "v1", empreinte, resultat,
    representations: [representation], enregistre_le: new Date("2026-12-21T15:00:00Z") };
  const provenance = { zone: { id: "z1", revision: 2 }, couche: { id: "c1", version: "v1", empreinte }, sourceId: "s1" };
  const droits = { consultation: "autorise", calcul: "autorise" };

  function monde({ lignes = [ligne] as unknown[], zone = 2 as number | null, contour = null as number | null, espace = true } = {}) {
    pilote.query.mockImplementation(async (sql: string) => ({
      rows: sql.includes("FROM studio05_resultats r") ? lignes
        : sql.includes("geodata_espaces") ? (espace ? [{ id: "esp" }] : [])
        : sql.includes("geodata_zones") ? (zone === null ? [] : [{ revision: zone, revision_geometrie: contour }]) : [],
    }));
  }
  const relire = (cartes: unknown[], mode?: string) =>
    request(app).post("/7/resultats/relecture").set("x-test-user", "a").send({ cartes, ...(mode ? { mode } : {}) });

  beforeEach(() => {
    pilote.couche.mockResolvedValue({ version_id: "v1", empreinte, droits, source_id: "s1" });
  });

  it("rend la carte disponible en relecture légère, sans recalcul ni écriture", async () => {
    monde();
    const { body } = await relire([carte]).expect(200);
    expect(body.lectures).toEqual([{ etat: "disponible", resultat, representation, enregistreLe: "2026-12-21T15:00:00.000Z", provenance }]);
    expect(pilote.calcul).not.toHaveBeenCalled();
    expect(sqls()[0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(sqls().some(sql => /INSERT|UPDATE|DELETE/.test(sql))).toBe(false);
  });

  it("qualifie chaque carte avec un motif du récit, dans l'ordre demandé", async () => {
    monde();
    const autres = [
      { ...carte, resultat: { id: "pas-un-uuid", revision: "1" } },
      { ...carte, resultat: { id: resultatId, revision: "2" } },
      { ...carte, representation: { id: "rep-1", revision: "2" } },
    ];
    expect((await relire(autres).expect(200)).body.lectures).toEqual(autres.map(() => ({ etat: "indisponible", motif: "absent" })));
    monde({ zone: 3 });
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("zone_divergente");
    monde({ zone: null });
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("indisponible");
    monde({ espace: false });
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("indisponible");
    monde();
    pilote.couche.mockResolvedValueOnce({ version_id: "v2", empreinte, droits });
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("empreinte_divergente");
    pilote.couche.mockResolvedValueOnce({ version_id: "v1", empreinte, droits: { consultation: "autorise", calcul: "refuse" } });
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("indisponible");
    pilote.couche.mockResolvedValueOnce(null);
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("indisponible");
    monde({ lignes: [] });
    expect((await relire([carte]).expect(200)).body.lectures[0].motif).toBe("absent");
  });

  it("relecture forte : le recalcul doit reproduire les valeurs enregistrées", async () => {
    monde();
    pilote.calcul.mockResolvedValueOnce({ statut: 200, valeur: { resultat: mesure } });
    expect((await relire([carte], "forte").expect(200)).body.lectures[0].etat).toBe("disponible");
    expect(pilote.calcul).toHaveBeenCalledWith(expect.anything(), "a",
      { zoneId: "z1", revisionZone: 2, coucheId: "c1", versionId: "v1", empreinte });
    pilote.calcul.mockResolvedValueOnce({ statut: 200, valeur: { resultat: { ...mesure, pourcentage: 68.76 } } });
    expect((await relire([carte], "forte").expect(200)).body.lectures[0].motif).toBe("preuve_alteree");
    pilote.calcul.mockResolvedValueOnce({ statut: 200, valeur: { resultat: { etat: "indisponible", motif: "geometries" } } });
    expect((await relire([carte], "forte").expect(200)).body.lectures[0].motif).toBe("preuve_alteree");
    pilote.calcul.mockResolvedValueOnce({ statut: 403, motif: "m" });
    expect((await relire([carte], "forte").expect(200)).body.lectures[0].motif).toBe("indisponible");
  });

  it("une zone seulement renommée garde sa carte, recalculée à la révision courante ; redessinée, elle la périme", async () => {
    monde({ zone: 4, contour: 2 });
    const { body } = await relire([carte]).expect(200);
    expect(body.lectures).toEqual([{ etat: "disponible", resultat, representation, enregistreLe: "2026-12-21T15:00:00.000Z", provenance }]);
    pilote.calcul.mockResolvedValueOnce({ statut: 200, valeur: { resultat: mesure } });
    expect((await relire([carte], "forte").expect(200)).body.lectures[0].etat).toBe("disponible");
    expect(pilote.calcul).toHaveBeenLastCalledWith(expect.anything(), "a",
      { zoneId: "z1", revisionZone: 4, coucheId: "c1", versionId: "v1", empreinte });
    for (const contour of [3, 4]) {
      monde({ zone: 4, contour });
      expect((await relire([carte]).expect(200)).body.lectures).toEqual([{ etat: "indisponible", motif: "zone_divergente" }]);
    }
  });

  it("borne la demande et ne lit que l'étude du compte", async () => {
    monde();
    await relire([]).expect(400);
    await relire(Array.from({ length: 25 }, () => carte)).expect(400);
    await relire([carte], "autre").expect(400);
    await request(app).post("/abc/resultats/relecture").set("x-test-user", "a").send({ cartes: [carte] }).expect(404);
    await request(app).post("/7/resultats/relecture").send({ cartes: [carte] }).expect(401);
    await relire([carte]).expect(200);
    const lecture = pilote.query.mock.calls.find(([sql]) => String(sql).includes("FROM studio05_resultats r"));
    expect(String(lecture![0])).toContain("e.utilisateur_id = $3 AND NOT e.archivee");
    expect(lecture![1]).toEqual(["7", [resultatId], "a"]);
  });
});
