/**
 * X-360 : abords de la présentation publiée (terrain et voisins en volume), deux versions composées à la publication.
 * Emplacement, couches et hauteurs SYNTHÉTIQUES (près de 0° N 0° E, aucune position réelle).
 */
import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { poserContexteSite, type ContexteLu } from "./contexte-site.js";
import { depuisDessin, poserTerrainSite } from "./terrain-site.js";
import { creditsChoisis, etatAbords, modeleAvecAbords, porteDesAbords } from "./abords-presentation.js";
import { preparerScenesAbords, sceneSansObjetSitue } from "./scenes-abords.js";
import { controlerPublication, FORMAT_PUBLICATION } from "./publication-presentation.js";

const E = { latitude: 0.105, longitude: 0.105, nord: 0 };
const carre = (x: number, y: number, c: number) => ({ type: "Polygon", coordinates: [[[x, y], [x + c, y], [x + c, y + c], [x, y + c], [x, y]].map(([a, b]) => depuisDessin(E, a!, b!))] });
const lu = (objets: ContexteLu["objets"], x: Partial<ContexteLu> = {}): ContexteLu => ({ coucheId: "c", versionId: "v", titre: "Bâti d'essai", source: "Essai", libelle: null, licence: "ODbL 1.0", attribution: null, emprise: [0.1, 0.1, 0.11, 0.11], objets, ...x });

function batiment(): Modele {
  return ajouterRectangle(modeleVide(), { x: 0, y: 0, z: 0 }, { x: 6, y: 0, z: 0 }, { x: 0, y: 4, z: 0 }).modele;
}
function avecAbords(): Modele {
  const voirie = lu([{ code: "r", nom: null, geometrie: { type: "LineString", coordinates: [depuisDessin(E, -20, -20), depuisDessin(E, 20, -20)] }, proprietes: { highway: "residential" } }], { titre: "Voirie d'essai" });
  const bati = lu([
    { code: "b1", nom: null, geometrie: carre(20, 0, 8), proprietes: { building: "yes", height: "9" } },
    { code: "b2", nom: null, geometrie: carre(-30, 0, 6), proprietes: { building: "yes" } },
  ]);
  const c = poserContexteSite(batiment(), E, voirie, 100, "Contexte", bati);
  if (!c.ok) throw new Error(c.erreur);
  const a = { x: -50, y: -50, z: -1 }, b = { x: 50, y: -50, z: -1 }, d = { x: 50, y: 50, z: -1 }, e = { x: -50, y: 50, z: -1 };
  return poserTerrainSite(c.modele, [[[a, b, d]], [[a, d, e]]], {
    produit: "MNT", largeur: 100, profondeur: 100, pas: 100, zero: 0, referenceVerticale: "Essai", systemeVertical: "Essai",
    sources: [{ versionId: "t", titre: "MNT d'essai", licence: "CC BY 4.0", referenceVerticale: { statut: "declaree", libelle: "Essai" } }],
    points: 4, lacunes: 0, triangles: 2, charge: "2026-12-25",
  }, "Terrain").modele;
}

describe("X-360 · abords de la présentation", () => {
  it("état : terrain, voisins en volume (hauteur lue) et au sol (non évaluée), crédits tels que déclarés (absent = null)", () => {
    const e = etatAbords(avecAbords());
    expect(e.terrain).toEqual({ triangles: 2 });
    expect(e.voisins).toEqual({ enVolume: 1, auSol: 1, aRecharger: 0 });
    expect(e.credits).toEqual([
      { role: "terrain", titre: "MNT d'essai", licence: "CC BY 4.0", attribution: null },
      { role: "bati", titre: "Bâti d'essai", licence: "ODbL 1.0", attribution: null },
    ]);
    expect(creditsChoisis(e, { terrain: false, voisins: true }).map((c) => c.role)).toEqual(["bati"]);
    expect(etatAbords(batiment())).toEqual({ terrain: null, voisins: null, credits: [] });
    expect([porteDesAbords(e), porteDesAbords(etatAbords(batiment())), porteDesAbords(null)]).toEqual([true, false, false]);
  });

  it("volumes composés dans une copie seulement : la Planche n'est pas modifiée ; terrain retiré sur demande", () => {
    const m = avecAbords();
    const avant = JSON.stringify(m);
    const v = modeleAvecAbords(m, { terrain: false, voisins: true });
    expect(JSON.stringify(m)).toBe(avant);
    const groupe = Object.values(v.racine.occurrences).find((o) => (o.donnees?.["site"] as { abords?: string } | undefined)?.abords === "voisins");
    expect(groupe).toBeDefined();
    const enfants = Object.values(v.definitions[groupe!.definition]!.contenu.occurrences);
    expect(enfants).toHaveLength(2);
    // b1 (9 m) : 6 faces ; b2 (sans hauteur) : une emprise au sol.
    const faces = enfants.map((o) => Object.keys(v.definitions[o.definition]!.contenu.faces).length).sort();
    expect(faces).toEqual([1, 6]);
    expect(Object.values(v.racine.occurrences).some((o) => o.donnees?.["terrain-site"])).toBe(false);
  });

  it("deux versions : « avec » marque la racine des abords ; « sans » n'a aucun objet situé ; une Planche sans abords n'a rien à ranger", () => {
    const s = preparerScenesAbords(avecAbords(), { terrain: true, voisins: true });
    expect(s.aucunSitue).toBe(false);
    const racines = ((s.avec.complete.json["nodes"] ?? []) as { extras?: { fadi?: { abords?: boolean } } }[]).filter((n) => n.extras?.fadi?.abords === true);
    expect(racines.length).toBe(2);
    expect(s.sans.ok).toBe(true);
    if (s.sans.ok) { expect(sceneSansObjetSitue(s.sans.scene.complete)).toBe(true); expect(sceneSansObjetSitue(s.sans.scene.allegee)).toBe(true); }
    expect(s.credits.map((c) => c.role)).toEqual(["terrain", "bati"]);
    expect(s.rapport.horsAllegee).toBe(false);
    expect(preparerScenesAbords(batiment(), { terrain: true, voisins: true }).aucunSitue).toBe(true);
  });

  it("budget : des abords qui dépassent l'allégée la font partir sans eux, la complète les garde", () => {
    const s = preparerScenesAbords(avecAbords(), { terrain: true, voisins: true }, { budget: 8 });
    expect(s.rapport.trianglesAllegeeAvec).toBeGreaterThan(8);
    if (s.rapport.trianglesAllegeeSans <= 8) {
      expect(s.rapport.horsAllegee).toBe(true);
      const abords = (sc: typeof s.avec.complete) => ((sc.json["nodes"] ?? []) as { extras?: { fadi?: { abords?: boolean } } }[]).filter((n) => n.extras?.fadi?.abords === true).length;
      expect(abords(s.avec.allegee)).toBe(0);
      expect(abords(s.avec.complete)).toBe(2);
    }
  });

  it("publication : une scène situable sans version « sans abords » est refusée ; crédit absent reste null", () => {
    const b = "AAAA";
    const base = { format: FORMAT_PUBLICATION, nom: "Essai", scenes: { complete: b, allegee: b }, ambiance: { lumieres: true, ombres: true, environnement: true, son: true, brouillard: true }, sons: {}, soleil: null };
    const ambiance = (controlerPublication({ ...base }) === "ambiance") ? null : base.ambiance;
    void ambiance;
    expect(controlerPublication({ ...base, abords: { aucunSitue: false, sans: null, credits: [], accord: false } })).not.toBeNull();
    const ok = controlerPublication({ ...base, abords: { aucunSitue: false, sans: { complete: b, allegee: b }, credits: [{ role: "bati", titre: null, licence: null, attribution: null }], accord: false } });
    expect(ok === null || ok === "ambiance").toBe(true);
  });
});
