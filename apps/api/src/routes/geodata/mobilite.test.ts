import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ couche: vi.fn(), query: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: {} }));
vi.mock("./consultation.js", () => ({ coucheConsultable: db.couche }));
vi.mock("../../lib/geodata/acces.js", async (original) => ({
  ...await original<object>(), espacePersonnel: async () => ({ id: "espace-test" }), requete: db.query,
}));
import { mobiliteRouter } from "./mobilite.js";
const app = express();
app.use(express.json(), (req, _res, next) => { req.user = { id: "test" } as NonNullable<typeof req.user>; next(); }, mobiliteRouter);
const route = (args: object) => request(app).post("/studio05/mobilite").send(args);
const equip = { type_geometrie: "point", qualification: "qualifiee", synthetique: false, periode: "2025", droits: { calcul: "autorise" }, source_titre: "Offre", version_id: "v1", empreinte: "abc", proprietes_exposees: ["categorie", "portee_service"] };
const offre = { methode: "offre", equipements: "e", code: "01" };
beforeEach(() => {
  vi.resetAllMocks();
  db.couche.mockResolvedValue(equip);
  db.query.mockResolvedValue([{ nom: "Lieu", distance: 155, proprietes: { categorie: "école", portee_service: "primaire", horaires: "privés" } }]);
});
it("restitue l'offre documentée et sa provenance sans divulguer de champ privé", async () => {
  const r = await route(offre).expect(200);
  expect(r.body).toMatchObject({ versionMethode: 1, offre: { categorie: "école", horaires: null, accessibilite: null }, sources: [{ source: "Offre", periode: "2025", version: "v1" }] });
  expect(r.body).not.toHaveProperty("valeur");
});
it("calcule la distance directe sur la géographie WGS84 et refuse une latitude invalide", async () => {
  const p = { ...offre, methode: "directe", lon: 3, lat: 40 };
  expect((await route(p).expect(200)).body).toMatchObject({ valeur: 155, unite: "m", methode: "directe" });
  expect(db.query.mock.calls[0]?.[0]).toContain("ST_Distance(geom::geography");
  await route({ ...p, lat: 95 }).expect(400);
});
it.each([{ droits: { calcul: "inconnu" }, status: 403 }, { qualification: "provisoire", status: 200 }, { periode: null, status: 200 }, { synthetique: true, status: 200 }])("refuse la couche hors critères", async ({ status, ...change }) => {
  db.couche.mockResolvedValue({ ...equip, ...change });
  expect((await route(offre).expect(status)).body).toHaveProperty("motif");
  expect(db.query).not.toHaveBeenCalled();
});
it("refuse un raccord équipement/réseau absent", async () => {
  db.couche.mockResolvedValueOnce(equip).mockResolvedValueOnce({ ...equip, type_geometrie: "ligne", proprietes_exposees: ["noeud_depart", "noeud_arrivee", "mode"] });
  const r = await route({ ...offre, methode: "distance-reseau", reseau: "r", mode: "marche", depart: "A" }).expect(200);
  expect(r.body.motif).toBe("acces-non-reference");
  expect(db.query).toHaveBeenCalledTimes(1);
});
it("calcule le temps sur les arcs du mode documenté et conserve les deux versions", async () => {
  db.couche.mockResolvedValueOnce({ ...equip, proprietes_exposees: [...equip.proprietes_exposees, "noeud_acces", "couche_reseau"] })
    .mockResolvedValueOnce({ ...equip, version_id: "v2", type_geometrie: "ligne", proprietes_exposees: ["noeud_depart", "noeud_arrivee", "mode", "duree_s"] });
  db.query.mockResolvedValueOnce([{ nom: "Test", proprietes: { categorie: "école", portee_service: "primaire", noeud_acces: "B", couche_reseau: "r" } }])
    .mockResolvedValueOnce([{ noeud_depart: "A", noeud_arrivee: "B", mode: "pmr", duree_s: 70, metres: 35 }]);
  const r = await route({ ...offre, methode: "temps-reseau", reseau: "r", mode: "pmr", depart: "A" }).expect(200);
  expect(r.body).toMatchObject({ mode: "pmr", valeur: 70, unite: "s", sources: [{ version: "v1" }, { version: "v2" }] });
  expect(db.query.mock.calls[1]?.[1]).toEqual(["r", "pmr", 2001]);
});
