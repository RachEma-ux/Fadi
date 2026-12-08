// Route Express et règles de droits réelles, pilote de base simulé. La recette SQL teste séparément PostGIS.
import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
const pilote = vi.hoisted(() => ({ query: vi.fn(), personnel: vi.fn(), release: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: {
  query: pilote.personnel, connect: async () => ({ query: pilote.query, release: pilote.release }),
} }));
import { ratioSpatialRouter } from "./ratio-spatial.js";
import { sqlRatioSpatial } from "../../lib/geodata/ratio-spatial.js";

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = { id: "compte" } as NonNullable<typeof req.user>; next(); });
app.use(ratioSpatialRouter);
const choix = { zoneId: "zone", revisionZone: 3, coucheId: "couche", versionId: "v4" };
const source = { droits: { calcul: "autorise" }, qualification: "qualifiee", type_geometrie: "polygone", empreinte: "hash", periode: "2025", source_id: "source" };

function preparer(couche: object | null, zone: { revision: number } | null) {
  pilote.query.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM geodata_couches")) return { rows: couche ? [couche] : [] };
    if (sql.startsWith("SELECT revision")) return { rows: zone ? [zone] : [] };
    if (sql === sqlRatioSpatial) return { rows: [{ denominateur: 8, couverte: 4, refuses: 0 }] };
    return { rows: [] };
  });
}
beforeEach(() => { vi.clearAllMocks(); pilote.personnel.mockResolvedValue({ rows: [{ id: "espace" }] }); });

it("vérifie la forme avant d'accéder à l'espace", async () => {
  await request(app).post("/ratios-spatiaux").send({ ...choix, revisionZone: 0 }).expect(400);
  expect(pilote.personnel).not.toHaveBeenCalled();
});
it.each([
  { couche: null, zone: { revision: 3 }, statut: 404 },
  { couche: source, zone: null, statut: 404 },
  { couche: source, zone: { revision: 5 }, statut: 409 },
  { couche: { ...source, droits: { calcul: "inconnu" } }, zone: { revision: 3 }, statut: 403 },
  { couche: { ...source, qualification: "provisoire" }, zone: { revision: 3 }, statut: 422 },
  { couche: { ...source, type_geometrie: "point" }, zone: { revision: 3 }, statut: 422 },
])("interrompt le calcul pour $statut", async ({ couche, zone, statut }) => {
  preparer(couche, zone);
  await request(app).post("/ratios-spatiaux").send(choix).expect(statut);
  expect(pilote.query.mock.calls.some(([sql]) => sql === sqlRatioSpatial)).toBe(false);
  expect(pilote.release).toHaveBeenCalledOnce();
});
it("renvoie les révisions utilisées et le ratio mesuré dans le même instantané", async () => {
  preparer(source, { revision: 3 });
  const { body } = await request(app).post("/ratios-spatiaux").send(choix).expect(200);
  expect(pilote.query).toHaveBeenCalledWith(sqlRatioSpatial, ["zone", "espace", 3, "couche"]);
  expect(pilote.query).toHaveBeenCalledWith("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
  expect(body).toMatchObject({ provenance: { ...choix, sourceId: "source", empreinte: "hash", periode: "2025" },
    definition: { id: "emprise-couche-sur-perimetre", version: 1 }, resultat: { pourcentage: 50, nonClasseM2: 4 } });
});
