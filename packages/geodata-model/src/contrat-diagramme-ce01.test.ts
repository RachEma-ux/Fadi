import { describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE, type Composition, type CoucheComposee } from "./composition.js";
import { lireDemandeDiagrammeCE01, resoudreDiagrammeCE01, type DemandeDiagrammeCE01, type PortesDiagrammeCE01, type PorteeDiagramme } from "./contrat-diagramme-ce01.js";

const d: DemandeDiagrammeCE01 = {
  format: "geospatial-diagram-reference/1", zone: { zoneId: "p118", revision: 2, crsSource: "OGC:CRS84" },
  composition: { carteId: "p118-contexte", revision: 3 }, methode: { id: "intersection", version: "1.0.0" },
};
const scope: PorteeDiagramme = { espaceId: "perso-1", cloisonId: "membre-1" };
const couche = (coucheId: string, visible = true, versionId = "r1"): CoucheComposee => ({
  coucheId, versionId, visible, opacite: 1, style: { mode: "simple", couleur: "#112233" }, filtre: null,
});
const comp = (couches = [couche("parcelles"), couche("cachee", false)]): Composition => ({ ...COMPOSITION_INITIALE, couches });
const define = (contenu = comp(), droits: unknown = { consultation: "autorise", calcul: "autorise", export: "autorise" }): PortesDiagrammeCE01 => ({
  peutLire: vi.fn(async () => true),
  methode: vi.fn(() => true),
  zone: vi.fn(async (_, ref) => ref),
  composition: vi.fn(async (_, ref) => ({ ref, contenu })),
  couche: vi.fn(async (_, ref) => ({ ...ref, attribution: "Source de test", licence: "Licence de test", droits })),
});

describe("CE-01, références versionnées et droits", () => {
  it("normalise la définition sans copier URL, géométrie, permissions ou clefs techniques", () => {
    expect(lireDemandeDiagrammeCE01({ ...d, geometry: {}, droits: {}, methode: { ...d.methode, serveur: "https://fournisseur.invalid" } })).toEqual(d);
    expect(lireDemandeDiagrammeCE01({ ...d, zone: { ...d.zone, revision: 1.5 } })).toBeNull();
    expect(lireDemandeDiagrammeCE01({ ...d, zone: { ...d.zone, crsSource: "EPSG:3857" } })).toBeNull();
    expect(lireDemandeDiagrammeCE01({ ...d, composition: { ...d.composition, revision: 0 } })).toBeNull();
  });

  it("ne résout aucune référence si la portée est refusée et revérifie l'accès en fin de lecture", async () => {
    const portes = define();
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes, peutLire: async () => false })).toEqual({ genre: "indisponible", entree: "acces" });
    expect(portes.zone).not.toHaveBeenCalled();
    const permission = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes, peutLire: permission })).toEqual({ genre: "indisponible", entree: "acces" });
    expect(permission).toHaveBeenCalledTimes(2);
  });

  it("n’interprète pas une version non prise en charge comme une autre méthode", async () => {
    const portes = define();
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes, methode: () => false })).toEqual({ genre: "indisponible", entree: "methode" });
    expect(portes.zone).not.toHaveBeenCalled();
  });

  it("refuse les substitutions de révision zone, carte et version de couche", async () => {
    const portes = define();
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes,
      zone: async (_, z) => ({ ...z, revision: 3 }) })).toEqual({ genre: "indisponible", entree: "zone" });
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes,
      composition: async (_, ref) => ({ contenu: comp(), ref: { ...ref, revision: 8 } }) })).toEqual({ genre: "indisponible", entree: "composition" });
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes,
      couche: async (_, c) => ({ ...c, versionId: "r2", licence: "licence", attribution: "source", droits: {} }) })).toEqual({ genre: "indisponible", entree: "couche" });
  });

  it("ne transmet pas les couches masquées et exige les droits appropriés pour chaque usage", async () => {
    const portes = define(comp(), { consultation: "autorise", calcul: "autorise", export: "inconnu" });
    const r = await resoudreDiagrammeCE01(d, scope, "consultation", portes);
    expect(r).toMatchObject({ genre: "pret", cleCalcul: null, provenance: { couches: [{ coucheId: "parcelles", versionId: "r1", licence: "Licence de test", attribution: "Source de test" }] } });
    expect(r.genre === "pret" && r.composition.couches.map((c) => c.coucheId)).toEqual(["parcelles"]);
    expect(portes.couche).toHaveBeenCalledExactlyOnceWith(scope, { coucheId: "parcelles", versionId: "r1" }, "consultation");
    expect(await resoudreDiagrammeCE01(d, scope, "export", portes)).toEqual({ genre: "usage-refuse", etat: "inconnu", usage: "export" });
    expect(await resoudreDiagrammeCE01(d, scope, "calcul", define(comp(), { calcul: "autorise", consultation: "refuse" })))
      .toEqual({ genre: "usage-refuse", etat: "refuse", usage: "consultation" });
  });

  it("évite le recalcul cosmétique ; invalide pour une source, méthode, zone ou cloison différente", async () => {
    const originaux = [couche("b"), couche("a")];
    const clé = async (dem: DemandeDiagrammeCE01, resolu: Composition, p = scope) => {
      const r = await resoudreDiagrammeCE01(dem, p, "calcul", define(resolu));
      if (r.genre !== "pret") throw new Error(r.genre);
      return r.cleCalcul;
    };
    const a = await clé(d, comp(originaux));
    const retouches = [...originaux].reverse().map((x) => ({ ...x, opacite: 0.4 }));
    expect(await clé({ ...d, composition: { ...d.composition, revision: 4 } },
      { ...comp(retouches), camera: { ...COMPOSITION_INITIALE.camera, cap: 40 } })).toBe(a);
    expect(await clé(d, comp([couche("a", true, "r2"), couche("b")]))).not.toBe(a);
    expect(await clé({ ...d, zone: { ...d.zone, revision: 5 } }, comp(originaux))).not.toBe(a);
    expect(await clé({ ...d, methode: { ...d.methode, version: "1.1.0" } }, comp(originaux))).not.toBe(a);
    expect(await clé(d, comp(originaux), { ...scope, cloisonId: "membre-2" })).not.toBe(a);
  });

  it("ne divulgue aucun détail d'une erreur du résolveur", async () => {
    const portes = define();
    const r = await resoudreDiagrammeCE01(d, scope, "calcul", { ...portes, zone: async () => { throw new Error("interne"); } });
    expect(r).toEqual({ genre: "indisponible", entree: "acces" });
  });
});
