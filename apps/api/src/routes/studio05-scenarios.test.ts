import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("../db/client.js", () => ({ pool: { query, connect: async () => ({ query, release() {} }) } }));
vi.mock("../middleware/require-auth.js", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
import { scenariosEtudesStudio05, sourcesScenariosStudio05 } from "./studio05-scenarios.js";

const app = express();
app.use(express.json(), (req, _res, next) => { req.user = { id: "owner" } as NonNullable<typeof req.user>; next(); });
app.use("/scenarios", sourcesScenariosStudio05);
app.use("/studies", scenariosEtudesStudio05);

const transfert = { revisionEtude: 1, producteur: "01", sourceId: "variant", revisionSource: "r2", objetId: "segment" };
const doc = { schemaVersion: "studio-document/1", units: "m", frame: "local-2d", objects: [
  { type: "line", id: "segment", start: { x: 1, y: 2 }, end: { x: 3, y: 4 } },
  { type: "circle", id: "cercle", center: { x: 0, y: 0 }, radius: 1 },
] };

function pilote(etude: number | null, source: string | null, rejeu = false) {
  query.mockImplementation(async (sql: string, args?: unknown[]) => {
    if (sql.startsWith("SELECT revision FROM studio05_etudes")) { expect(args).toEqual(["1", "owner"]); return { rows: etude ? [{ revision: etude }] : [] }; }
    if (sql.includes("SELECT r.id AS revision")) { expect(args).toEqual(["owner", "variant"]); return { rows: source ? [{ revision: source, auteur: "author", document: doc }] : [] }; }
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
  expect(query.mock.calls.find(([sql]) => String(sql).includes("SELECT r.id AS revision"))?.[0]).toContain("FOR SHARE OF v, r, s");
});

it("liste les sources du compte et les seuls segments pris en charge", async () => {
  query.mockImplementation(async (sql: string, args?: unknown[]) => {
    if (sql.startsWith("SELECT id, nom, version::text")) { expect(args).toEqual(["owner"]); return { rows: [{ id: "p", nom: "Planche", revision: "3" }] }; }
    if (sql.includes("SELECT r.id AS revision")) { expect(sql).not.toContain("FOR SHARE"); return { rows: [{ revision: "r2", auteur: "author", document: doc }] }; }
    return { rows: [] };
  });
  expect((await request(app).get("/scenarios/sources/00").expect(200)).body).toEqual({ sources: [{ id: "p", nom: "Planche", revision: "3" }] });
  expect((await request(app).get("/scenarios/sources/01/variant").expect(200)).body).toEqual({ revision: "r2", segments: [{ id: "segment", repere: "local-2d", unite: "m" }] });
  await request(app).get("/scenarios/sources/02").expect(404);
  expect(ecritures()).toEqual([]);
});

it("relit les droits sur la source et ne divulgue pas l’auteur dans la liste des reçus", async () => {
  query.mockImplementation(async (sql: string) => {
    if (sql.startsWith("SELECT id FROM studio05_etudes")) return { rows: [{ id: "1" }] };
    if (sql.trimStart().startsWith("SELECT l.id")) {
      expect(sql).toContain("b.proprietaire_id = $2");
      expect(sql).toContain("a.can_export");
      expect(sql).not.toContain("auteur_source");
      return { rows: [] };
    }
    return { rows: [] };
  });
  expect((await request(app).get("/studies/1/scenarios").expect(200)).body).toEqual({ scenarios: [] });
});
