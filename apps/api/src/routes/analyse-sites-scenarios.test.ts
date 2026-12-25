import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("../db/client.js", () => ({ pool: { query, connect: async () => ({ query, release() {} }) } }));
vi.mock("../middleware/require-auth.js", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
import { scenariosEtudesStudio05, sourcesScenariosStudio05 } from "./analyse-sites-scenarios.js";

const app = express();
app.use(express.json(), (req, _res, next) => { req.user = { id: "owner" } as NonNullable<typeof req.user>; next(); });
app.use("/scenarios", sourcesScenariosStudio05);
app.use("/studies", scenariosEtudesStudio05);

const transfert = { revisionEtude: 1, producteur: "01", sourceId: "variant", incarnationSource: null, revisionSource: "r2", objetId: "segment" };
const doc = { schemaVersion: "studio-document/1", units: "m", frame: "local-2d", objects: [
  { type: "line", id: "segment", start: { x: 1, y: 2 }, end: { x: 3, y: 4 } },
  { type: "circle", id: "cercle", center: { x: 0, y: 0 }, radius: 1 },
] };

function pilote(etude: number | null, source: string | null, rejeu = false) {
  query.mockImplementation(async (sql: string, args?: unknown[]) => {
    if (sql.startsWith("SELECT revision FROM studio05_etudes")) { expect(args).toEqual(["1", "owner"]); return { rows: etude ? [{ revision: etude }] : [] }; }
    if (sql.includes("SELECT r.id AS revision")) { expect(args).toEqual(["owner", "variant"]); return { rows: source ? [{ revision: source, incarnation: null, auteur: "author", document: doc }] : [] }; }
    if (sql.startsWith("SELECT id FROM users")) return { rows: [{ id: "author" }] };
    if (sql.startsWith("INSERT INTO studio05_scenarios")) return { rows: rejeu ? [] : [{ id: "12" }] };
    if (sql.trimStart().startsWith("SELECT id FROM studio05_scenarios")) return { rows: [{ id: "12" }] };
    return { rows: [] };
  });
}
const ecritures = () => query.mock.calls.map(([sql]) => String(sql).trimStart()).filter(sql => /^(INSERT|UPDATE|DELETE)/.test(sql));

beforeEach(() => { query.mockReset(); });

it.each([[null, "r2", 404], [1, null, 404], [2, "r2", 409], [1, "r3", 409]] as const)("arrête la réception (étude %s, source %s) au statut %i", async (etude, source, statut) => {
  pilote(etude, source);
  await request(app).post("/studies/1/scenarios").send(transfert).expect(statut);
  expect(ecritures()).toEqual([]);
});

it("refuse les champs injectés, l’identifiant d’étude invalide et la géométrie non prise en charge", async () => {
  pilote(1, "r2");
  await request(app).post("/studies/1/scenarios").send({ ...transfert, compte: "other" }).expect(400);
  await request(app).post("/studies/1/scenarios").send({ ...transfert, incarnationSource: "7c0f3a52-6a55-4d0a-9d0c-6f1d6a1b2c3d" }).expect(400);
  await request(app).post("/studies/1/scenarios").send({ ...transfert, producteur: "00" }).expect(400);
  await request(app).post("/studies/0x1/scenarios").send(transfert).expect(400);
  expect(query).not.toHaveBeenCalled();
  await request(app).post("/studies/1/scenarios").send({ ...transfert, objetId: "cercle" }).expect(422);
  expect(ecritures()).toEqual([]);
});

it.each([false, true])("rend un reçu stable, segment dans son repère natif, sans écrire la source (rejeu %s)", async rejeu => {
  pilote(1, "r2", rejeu);
  const { body } = await request(app).post("/studies/1/scenarios").send(transfert).expect(rejeu ? 200 : 201);
  expect(body).toEqual({ id: "12", revisionEtude: 1, revisionSource: "r2",
    segment: { id: "segment", repere: "local-2d", unite: "m", debut: { x: 1, y: 2 }, fin: { x: 3, y: 4 } } });
  expect(ecritures()).toHaveLength(1);
  expect(ecritures()[0]).toMatch(/^INSERT INTO studio05_scenarios/);
  expect(query.mock.calls.filter(([sql]) => /SELECT r\.id AS revision|FOR (KEY )?SHARE/.test(String(sql))).map(([sql]) => /FOR (KEY )?SHARE.*$/.exec(String(sql))?.[0]))
    .toEqual([undefined, "FOR KEY SHARE", "FOR SHARE", "FOR SHARE OF v, r, s"]);
});

it("liste les sources du compte et les seuls segments pris en charge", async () => {
  query.mockImplementation(async (sql: string, args?: unknown[]) => {
    if (sql.startsWith("SELECT id, nom, version::text")) { expect(args).toEqual(["owner"]); return { rows: [{ id: "p", nom: "Planche", revision: "3" }] }; }
    if (sql.includes("SELECT r.id AS revision")) { expect(sql).not.toContain("FOR SHARE"); return { rows: [{ revision: "r2", incarnation: null, auteur: "author", document: doc }] }; }
    return { rows: [] };
  });
  expect((await request(app).get("/scenarios/sources/00").expect(200)).body).toEqual({ sources: [{ id: "p", nom: "Planche", revision: "3" }] });
  expect((await request(app).get("/scenarios/sources/01/variant").expect(200)).body).toEqual({ revision: "r2", incarnation: null, segments: [{ id: "segment", repere: "local-2d", unite: "m", debut: { x: 1, y: 2 }, fin: { x: 3, y: 4 } }],
    lisible: true, ecarts: [{ motif: "type_non_pris_en_charge", nombre: 1, exemples: [] }] });
  await request(app).get("/scenarios/sources/02").expect(404);
  expect(ecritures()).toEqual([]);
});

it("relit les droits sur la source et ne divulgue pas l’auteur dans la liste des reçus", async () => {
  query.mockImplementation(async (sql: string) => {
    if (sql.startsWith("SELECT id FROM studio05_etudes")) return { rows: [{ id: "1" }] };
    if (sql.trimStart().startsWith("SELECT l.id")) {
      expect(sql).toContain("b.proprietaire_id = $2 AND b.incarnation = l.incarnation_source");
      expect(sql).toContain("a.can_export");
      expect(sql.match(/auteur_source.*/g)).toEqual(['auteur_source IS NOT NULL AS "auteurDisponible"']);
      return { rows: [] };
    }
    return { rows: [] };
  });
  expect((await request(app).get("/studies/1/scenarios").expect(200)).body).toEqual({ scenarios: [] });
});
