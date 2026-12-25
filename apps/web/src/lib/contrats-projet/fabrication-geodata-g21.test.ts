import { describe, expect, it, vi } from "vitest";
import { exemple } from "./exemple-k1.test-utils";
import { controlerFabricationG21, type DemandeG21, type RaccordG21 } from "./fabrication-geodata-g21";

function preparation() {
  const { contrat, attendu } = exemple();
  const terrain = contrat.terrain!;
  const site = { ...contrat, terrain: { ...terrain,
    profils: terrain.profils.map(l => l.map(p => ({ ...p, couverte: true }))) } };
  const laser = { mode: "laser", echelle: 50, profil: "test", source: site.site.sources[0]! } as const;
  const impression = { mode: "impression", echelle: 50, plateauMm: [200, 200, 150], seuilMm: 1 } as const;
  const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 0 }];
  const raccord: RaccordG21 = {
    contours: () => [{ classe: "exterieure", points }],
    decoupe: vi.fn(() => ({ largeur: 20, hauteur: 20 })),
    relief: () => [[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }], [{ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 1 }]],
    impression: vi.fn(() => ({ dimensionsMm: [20, 20, 20], depasse: [false, false, false], epaisseursConformes: true })),
  };
  const lire = (demande: DemandeG21, options: Partial<RaccordG21> = {}) =>
    controlerFabricationG21(site, attendu, demande, () => true, { ...raccord, ...options });
  return { contrat, site, attendu, laser, impression, raccord, lire, points };
}

describe("G21 · préparation des contrôles de fabrication", () => {
  it("transmet le profil et l’échelle, garde les dimensions de sortie du destinataire", () => {
    const { lire, laser, impression, raccord } = preparation();
    expect(lire(laser)).toMatchObject({ ok: true, contours: { exterieurs: 1, interieurs: 0 }, dimensionsMm: [20, 20] });
    expect(raccord.decoupe).toHaveBeenCalledWith(expect.any(Array), laser.profil, laser.echelle);
    expect(lire(impression)).toMatchObject({ ok: true, dimensionsMm: [20, 20, 20] });
    expect(raccord.impression).toHaveBeenCalledWith(expect.any(Array), impression.plateauMm, 50, 1);
  });
  it("ne lance aucun contrôle si la source ou les droits ne sont pas relus", () => {
    const { site, attendu, raccord, laser, lire } = preparation();
    expect(controlerFabricationG21(site, attendu, laser, () => false, raccord)).toEqual({ ok: false, motif: "droits" });
    expect(lire({ ...laser, source: { ...laser.source, versionId: "autre" } }).ok).toBe(false);
    expect(controlerFabricationG21(site, attendu, laser, () => true, null)).toEqual({ ok: false, motif: "raccord" });
    expect(raccord.decoupe).not.toHaveBeenCalled();
  });
  it("refuse un profil absent, une échelle nulle et les contours ouverts", () => {
    const { lire, laser, points, raccord } = preparation();
    expect(lire({ ...laser, profil: "" }).ok).toBe(false);
    expect(lire({ ...laser, echelle: 0 }).ok).toBe(false);
    expect(lire(laser, { contours: () => [{ classe: "exterieure", points: points.slice(0, 3) }] }).ok).toBe(false);
    expect(raccord.decoupe).not.toHaveBeenCalled();
  });
  it("ne comble pas les lacunes de K1 et refuse une grille tronquée", () => {
    const { lire, contrat, attendu, impression, raccord } = preparation();
    expect(controlerFabricationG21(contrat, attendu, impression, () => true, raccord))
      .toEqual({ ok: false, motif: "couverture", manquants: 1, total: 4 });
    expect(lire(impression, { relief: () => [] }).ok).toBe(false);
    expect(raccord.impression).not.toHaveBeenCalled();
  });
  it("respecte les refus de plateau et les épaisseurs non évaluées", () => {
    const { lire, impression } = preparation();
    for (const depasse of [true, false]) {
      expect(lire(impression, { impression: () => ({
        dimensionsMm: [20, 20, 20], depasse: [depasse, false, false], epaisseursConformes: null,
      }) })).toEqual({ ok: false, motif: depasse ? "plateau" : "epaisseurs" });
    }
  });
});
