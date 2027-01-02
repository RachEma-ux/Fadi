import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ couche: vi.fn(), query: vi.fn(), site: vi.fn() }));
vi.mock("../../lib/sites/depot.js", () => ({ lireSite: db.site }));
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
  db.site.mockResolvedValue({ id: "s1", revision: 3, position: { longitude: 6.63, latitude: 46.52, source: "Conversion", hypothese: false } });
  db.query.mockResolvedValue([{ nom: "Lieu", distance: 155, proprietes: { categorie: "école", portee_service: "primaire", horaires: "privés" } }]);
});
it("restitue l'offre documentée et sa provenance sans divulguer de champ privé", async () => {
  const r = await route(offre).expect(200);
  expect(r.body).toMatchObject({ versionMethode: 1, offre: { categorie: "école", horaires: null, accessibilite: null }, sources: [{ source: "Offre", periode: "2025", version: "v1" }] });
  expect(r.body).not.toHaveProperty("valeur");
});
it("X-014 : un horaire fait d'espaces n'est pas documenté", async () => {
  db.couche.mockResolvedValue({ ...equip, proprietes_exposees: [...equip.proprietes_exposees, "horaires", "accessibilite"] });
  db.query.mockResolvedValue([{ nom: "Lieu", distance: 155, proprietes: { categorie: "école", portee_service: "primaire", horaires: " \t ", accessibilite: " plain-pied " } }]);
  expect((await route(offre).expect(200)).body.offre).toMatchObject({ horaires: null, accessibilite: "plain-pied" });
  });
it.each(["", "   ", "\u00a0\t"])("rend « non documentés » des horaires et une accessibilité vides ou en espaces (%j)", async (vide) => {
  db.couche.mockResolvedValue({ ...equip, proprietes_exposees: [...equip.proprietes_exposees, "horaires", "accessibilite"] });
  const lire = async (horaires: string, accessibilite: string) => {
    db.query.mockResolvedValue([{ nom: "Lieu", proprietes: { categorie: "école", portee_service: "primaire", horaires, accessibilite } }]);
    return (await route(offre).expect(200)).body.offre;
  };
  expect(await lire(vide, vide)).toMatchObject({ horaires: null, accessibilite: null });
  expect(await lire("8 h à 18 h", vide)).toMatchObject({ horaires: "8 h à 18 h", accessibilite: null });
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
  const r = await route({ ...offre, methode: "distance-reseau", reseau: "r", mode: "marche", depart: "A", site: { id: "s1", revision: 3 } }).expect(200);
  expect(r.body.motif).toBe("acces-non-reference");
  expect(db.query).toHaveBeenCalledTimes(1);
});
it("calcule le temps sur les arcs du mode documenté et conserve les deux versions", async () => {
  db.couche.mockResolvedValueOnce({ ...equip, proprietes_exposees: [...equip.proprietes_exposees, "noeud_acces", "couche_reseau"] })
    .mockResolvedValueOnce({ ...equip, version_id: "v2", type_geometrie: "ligne", proprietes_exposees: ["noeud_depart", "noeud_arrivee", "mode", "duree_s"] });
  db.query.mockResolvedValueOnce([{ nom: "Test", proprietes: { categorie: "école", portee_service: "primaire", noeud_acces: "B", couche_reseau: "r" } }])
    .mockResolvedValueOnce([{ noeud: "A", depart_present: true, distance: 12 }])
    .mockResolvedValueOnce([{ noeud_depart: "A", noeud_arrivee: "B", mode: "pmr", duree_s: 70, metres: 35 }]);
  const r = await route({ ...offre, methode: "temps-reseau", reseau: "r", mode: "pmr", depart: "A", site: { id: "s1", revision: 3 } }).expect(200);
  expect(r.body).toMatchObject({ mode: "pmr", valeur: 70, unite: "s", sources: [{ version: "v1" }, { version: "v2" }] });
  expect(db.site).toHaveBeenCalledWith("test", "s1");
  expect(db.query.mock.calls[1]?.[1]).toEqual(["r", "pmr", 6.63, 46.52, "A"]);
  expect(db.query.mock.calls[2]?.[1]).toEqual(["r", "pmr", 2001]);
});

describe("relecture (P2) : nœud de départ contrôlé côté serveur", () => {
  const reseau = { ...offre, methode: "distance-reseau", reseau: "r", mode: "marche", depart: "A", site: { id: "s1", revision: 3 } };
  const preparer = () => {
    db.couche.mockResolvedValueOnce({ ...equip, proprietes_exposees: [...equip.proprietes_exposees, "noeud_acces", "couche_reseau"] })
      .mockResolvedValueOnce({ ...equip, type_geometrie: "ligne", proprietes_exposees: ["noeud_depart", "noeud_arrivee", "mode"] });
    db.query.mockResolvedValueOnce([{ nom: "Test", proprietes: { categorie: "école", portee_service: "primaire", noeud_acces: "B", couche_reseau: "r" } }]);
  };
  it("refuse un départ sans site du contexte (paramètres invalides), sans aucune lecture", async () => {
    const { site: _site, ...sansSite } = reseau;
    expect((await route(sansSite).expect(400)).body).toEqual({ motif: "parametres-invalides" });
    expect(db.query).not.toHaveBeenCalled();
  });
  it("refuse un nœud absent du réseau pour ce mode, sans lire les arcs", async () => {
    preparer();
    db.query.mockResolvedValueOnce([{ noeud: "C", depart_present: false, distance: 4 }]);
    expect((await route(reseau).expect(200)).body).toMatchObject({ motif: "depart-hors-reseau" });
    expect(db.query).toHaveBeenCalledTimes(2);
  });
  it("refuse un nœud du réseau qui n'est pas le plus proche du site, sans lire les arcs", async () => {
    preparer();
    db.query.mockResolvedValueOnce([{ noeud: "C", depart_present: true, distance: 4 }]);
    expect((await route(reseau).expect(200)).body).toMatchObject({ motif: "depart-non-autorise" });
    expect(db.query).toHaveBeenCalledTimes(2);
    expect(String(db.query.mock.calls[1]?.[0])).toMatch(/ST_StartPoint\(geom\)[\s\S]*ST_EndPoint\(geom\)[\s\S]*ORDER BY distance, noeud LIMIT 1/);
  });
  it("site inconnu du compte : 404 ; révision changée ou position non évaluée : refus, sans lire les nœuds", async () => {
    preparer();
    db.site.mockResolvedValueOnce(null);
    await route(reseau).expect(404);
    preparer();
    db.site.mockResolvedValueOnce({ id: "s1", revision: 4, position: { longitude: 6, latitude: 46 } });
    expect((await route(reseau).expect(200)).body).toMatchObject({ motif: "revision-site" });
    preparer();
    db.site.mockResolvedValueOnce({ id: "s1", revision: 3, position: null });
    expect((await route(reseau).expect(200)).body).toMatchObject({ motif: "position-site-non-evaluee" });
    expect(db.query).toHaveBeenCalledTimes(3);
  });
});
