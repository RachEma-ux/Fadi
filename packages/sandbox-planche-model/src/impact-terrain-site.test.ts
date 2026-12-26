import { describe, expect, it } from "vitest";
import { definirDonneesOccurrence, modeleVide, type Modele } from "./geometrie-libre.js";
import { impactTerrainSiteCourant, referencerImpactTerrainSite } from "./impact-terrain-site.js";
import { CLE_TERRAIN_SITE, poserTerrainSite, terrainSiteDe } from "./terrain-site.js";

// Une seule face synthétique suffit pour isoler la désignation de la géométrie et du rayon.
function poser(modele: Modele) {
  return poserTerrainSite(modele, [[[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }]]], {
    produit: "MNT", largeur: 1, profondeur: 1, pas: 1, zero: 0, referenceVerticale: "EPSG:5720",
    sources: [{ versionId: "B" }, { versionId: "A" }, { versionId: "B" }],
    points: 3, lacunes: 0, triangles: 1, charge: "2026-12-06T00:00:00Z",
  }, "Terrain témoin");
}

const { modele, occurrence } = poser(modeleVide());
const impact = referencerImpactTerrainSite(modele, "P1", [occurrence])!;

/** Change exclusivement la provenance, à occurrence et révision identiques. */
function avecVersions(...versions: string[]): Modele {
  const terrain = terrainSiteDe(modele)!;
  return definirDonneesOccurrence(modele, occurrence, {
    [CLE_TERRAIN_SITE]: { ...terrain.info, sources: versions.map(versionId => ({ versionId })) },
  }).modele;
}

describe("désignation du terrain du site", () => {
  it("capture toutes les versions sans dépendre de leur ordre ni de leurs répétitions", () => {
    expect(impact).toEqual({ revisionPlanche: "P1", occurrence, versionsTerrain: ["A", "B"] });
    expect(terrainSiteDe(modele)!.info.sources.map(s => s.versionId)).toEqual(["B", "A", "B"]);
    expect(impactTerrainSiteCourant(avecVersions("A", "B"), "P1", impact)).toBe(true);
  });

  it("refuse une réponse tardive après changement de la seule révision ou de la seule occurrence", () => {
    expect(impactTerrainSiteCourant(modele, "P2", impact)).toBe(false);
    const suivant = poser(modele);
    expect(suivant.occurrence).not.toBe(occurrence);
    expect(impactTerrainSiteCourant(suivant.modele, "P1", impact)).toBe(false);
    expect(referencerImpactTerrainSite(suivant.modele, "P1", [occurrence, suivant.occurrence])).toBeNull();
    expect(impactTerrainSiteCourant(modeleVide(), "P1", impact)).toBe(false);
  });

  it("distingue deux dessins même si les identifiants locaux de leurs terrains coïncident", () => {
    const autre = poser(modeleVide());
    expect(autre.occurrence).toBe(occurrence);
    const capture = referencerImpactTerrainSite(modele, "dessin-A.r1", [occurrence])!;
    expect(impactTerrainSiteCourant(autre.modele, "dessin-B.r1", capture)).toBe(false);
  });

  it("refuse le retrait, l'ajout ou le remplacement d'une seule version, même si la première reste", () => {
    for (const versions of [["A"], ["A", "B", "C"], ["A", "C"]]) {
      expect(impactTerrainSiteCourant(avecVersions(...versions), "P1", impact)).toBe(false);
    }
  });

  it("refuse un chemin vide et toute provenance incomplète au lieu de ne garder que la partie valide", () => {
    expect(referencerImpactTerrainSite(modele, "P1", [])).toBeNull();
    expect(referencerImpactTerrainSite(avecVersions(), "P1", [occurrence])).toBeNull();
    for (const id of ["", "  ", "x".repeat(129)]) {
      expect(referencerImpactTerrainSite(modele, id, [occurrence])).toBeNull();
      expect(referencerImpactTerrainSite(avecVersions("A", id, "B"), "P1", [occurrence])).toBeNull();
    }
    const limite = "x".repeat(128);
    expect(referencerImpactTerrainSite(avecVersions(limite), limite, [occurrence])?.versionsTerrain).toEqual([limite]);
  });
});
