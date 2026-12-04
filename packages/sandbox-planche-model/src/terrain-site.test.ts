import { describe, expect, it } from "vitest";
import { contexte, modeleVide } from "./geometrie-libre.js";
import { texteCote, valeurCote } from "./cotes.js";
import {
  PLAFOND_POINTS_TERRAIN_SITE,
  altitudeTerrainSite,
  construireTerrainSite,
  controlerReferences,
  depuisDessin,
  planTerrainSite,
  poserGrilleCotesTerrain,
  poserTerrainSite,
  terrainSiteDe,
  versDessin,
  type PointTerrainLu,
  type SourceTerrainLue,
} from "./terrain-site.js";

const EMPL = { latitude: 46.5191, longitude: 6.6323, nord: 30 };
const SOURCE: SourceTerrainLue = { versionId: "v1", titre: "MNT d'essai", produit: "MNT", pas: { metres: 1 }, referenceVerticale: { statut: "declaree", code: "EPSG:5720", libelle: "NGF-IGN69" } };
/** Terrain d'essai : un plan incliné connu (aucune donnée réelle). */
const alt = (x: number, y: number) => 412 + 0.05 * x - 0.02 * y;

/** Simule GeoData : chaque profil est échantillonné aux abscisses du plan, altitude lue sur le plan d'essai. */
function profils(largeur: number, profondeur: number, pas: number, trou?: (x: number, y: number) => boolean): PointTerrainLu[][] {
  const xs: number[] = [];
  for (let k = 0; k * pas < largeur - 1e-9; k++) xs.push(k * pas);
  xs.push(largeur);
  const ys: number[] = [];
  for (let k = 0; k * pas < profondeur - 1e-9; k++) ys.push(k * pas);
  ys.push(profondeur);
  return ys.map((yy) =>
    xs.map((xx) => {
      const x = xx - largeur / 2;
      const y = yy - profondeur / 2;
      const [lon, lat] = depuisDessin(EMPL, x, y);
      return { lon, lat, altitude: trou?.(x, y) ? null : alt(x, y), source: "v1" };
    }),
  );
}

describe("terrain du site depuis GeoData (cas 4, C3, étape 1)", () => {
  it("convertit le dessin en WGS 84 et retour, nord vrai compris", () => {
    for (const [x, y] of [[0, 0], [60, -40], [-25.5, 33.3]] as const) {
      const [lon, lat] = depuisDessin(EMPL, x, y);
      const r = versDessin(EMPL, lon, lat);
      expect(r.x).toBeCloseTo(x, 9);
      expect(r.y).toBeCloseTo(y, 9);
    }
    // Avec un nord à 0°, l'axe vert pointe vers le nord : la latitude monte, la longitude ne bouge pas.
    const [lon, lat] = depuisDessin({ ...EMPL, nord: 0 }, 0, 100);
    expect(lon).toBeCloseTo(EMPL.longitude, 12);
    expect((lat - EMPL.latitude) * 111_000).toBeGreaterThan(99);
  });

  it("prépare un profil par rang et refuse sans Emplacement, réglage faux ou grille trop grande", () => {
    const p = planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 2, produit: "MNT" });
    expect(p.ok && [p.nx, p.ny, p.points, p.triangles, p.lignes.length]).toEqual([61, 41, 2501, 4800, 41]);
    expect(planTerrainSite(null, { largeur: 120, profondeur: 80, pas: 2, produit: "MNT" })).toEqual({ ok: false, erreur: "emplacement" });
    expect(planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 0, produit: "MNT" })).toEqual({ ok: false, erreur: "reglage" });
    const trop = planTerrainSite(EMPL, { largeur: 1000, profondeur: 1000, pas: 1, produit: "MNT" });
    expect(!trop.ok && trop.erreur).toBe("trop-grand");
    expect(!trop.ok && (trop.points ?? 0) > PLAFOND_POINTS_TERRAIN_SITE).toBe(true);
    // Un pas minuscule est refusé par le compte, sans allouer les abscisses (200 millions de points ici).
    const minuscule = planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 0.000001, produit: "MNT" });
    expect(!minuscule.ok && minuscule.erreur).toBe("trop-grand");
    expect(!minuscule.ok && (minuscule.points ?? 0) > 9e15).toBe(true);
    // Le compte suit les abscisses, bout compris, pour un pas qui ne tombe pas juste.
    const p3 = planTerrainSite(EMPL, { largeur: 10, profondeur: 7, pas: 3, produit: "MNT" });
    expect(p3.ok && [p3.nx, p3.ny, p3.points]).toEqual([5, 4, 20]);
  });

  it("refuse une source dont la référence verticale n'est pas celle du ±0,00", () => {
    expect(controlerReferences([SOURCE], "NGF-IGN69")).toBeNull();
    expect(controlerReferences([SOURCE], "epsg:5720")).toBeNull();
    expect(controlerReferences([SOURCE], undefined)).toBe("vertical-absent");
    expect(controlerReferences([SOURCE], "EGM2008")).toBe("vertical-different");
    expect(controlerReferences([{ ...SOURCE, referenceVerticale: { statut: "non-declaree" } }], "NGF-IGN69")).toBe("vertical-different");
  });

  it("triangule en cotes relatives au ±0,00, laisse les lacunes en trous et lit l'altitude au point", () => {
    const rangs = profils(40, 20, 5, (x, y) => Math.abs(x - 10) < 1e-6 && Math.abs(y) < 1e-6);
    expect(construireTerrainSite(EMPL, rangs, null)).toEqual({ ok: false, erreur: "zero" });
    const t = construireTerrainSite(EMPL, rangs, 410);
    if (!t.ok) throw new Error("terrain refusé");
    expect(t.points).toBe(45);
    expect(t.lacunes).toBe(1);
    // 8 × 4 mailles, 2 triangles chacune, moins les 6 triangles qui touchent le point manquant.
    expect(t.faces.length).toBe(64 - 6);
    const info = { produit: "MNT" as const, largeur: 40, profondeur: 20, pas: 5, zero: 410, referenceVerticale: "NGF-IGN69 (EPSG:5720)", sources: [SOURCE], points: t.points, lacunes: t.lacunes, triangles: t.faces.length, charge: "2026-11-29T20:00:00Z" };
    const r = poserTerrainSite(modeleVide(), t.faces, info, "Terrain naturel · GeoData");
    expect(r.remplace).toBe(false);
    const o = r.modele.racine.occurrences[r.occurrence]!;
    expect(o.verrouille).toBe(true);
    // Diagonales adoucies (une par maille gardée : 32 − 2 mailles vides autour du trou), grille tracée.
    const aretes = Object.values(contexte(r.modele, r.occurrence).aretes);
    expect(aretes.filter((a) => a.adoucie).length).toBe(30);
    expect(aretes.filter((a) => !a.adoucie).length).toBeGreaterThan(0);
    expect(terrainSiteDe(r.modele)?.info.lacunes).toBe(1);
    // Le plan d'essai est retrouvé exactement (cote relative = altitude − 410), le trou n'a pas d'altitude.
    const a = altitudeTerrainSite(r.modele, -12.3, 4.1);
    expect(a?.z).toBeCloseTo(alt(-12.3, 4.1) - 410, 6);
    expect(altitudeTerrainSite(r.modele, 10, 0.5)).toBeNull();
    expect(altitudeTerrainSite(r.modele, 300, 0)).toBeNull();
    // Recharger remplace le terrain GeoData (un seul groupe), jamais autre chose.
    const r2 = poserTerrainSite(r.modele, t.faces, info, "Terrain naturel · GeoData");
    expect(r2.remplace).toBe(true);
    expect(Object.values(r2.modele.racine.occurrences).length).toBe(1);
  });

  it("pose une grille de cotes NGF et la remplace quand le pas change", () => {
    const t = construireTerrainSite(EMPL, profils(40, 20, 5, (x, y) => Math.abs(x - 10) < 1e-6 && Math.abs(y) < 1e-6), 410);
    if (!t.ok) throw new Error("terrain refusé");
    const info = { produit: "MNT" as const, largeur: 40, profondeur: 20, pas: 5, zero: 410, referenceVerticale: "NGF-IGN69", sources: [SOURCE], points: t.points, lacunes: t.lacunes, triangles: t.faces.length, charge: "2026-11-29T20:00:00Z" };
    const m = poserTerrainSite(modeleVide(), t.faces, info, "Terrain").modele;
    expect(poserGrilleCotesTerrain(modeleVide(), 10)).toEqual({ ok: false, erreur: "terrain" });
    const g = poserGrilleCotesTerrain(m, 10);
    if (!g.ok) throw new Error("grille refusée");
    // Points (−20…20 pas 10) × (−10…10 pas 10) = 15 ; celui en (10, 0) tombe dans la lacune.
    expect([g.cotes, g.omises]).toEqual([14, 1]);
    const cotes = Object.values(g.modele.annotations?.cotes ?? {});
    expect(cotes.length).toBe(14);
    expect(cotes.every((c) => c.genre === "niveau" && c.reference === "ngf")).toBe(true);
    const g2 = poserGrilleCotesTerrain(g.modele, 20);
    if (!g2.ok) throw new Error("grille refusée");
    expect(Object.values(g2.modele.annotations?.cotes ?? {}).length).toBe(g2.cotes);
    expect(terrainSiteDe(g2.modele)?.info.pasCotes).toBe(20);
  });
});

describe("terrain du site : écarts de la recette F09 sur données réelles (4 décembre 2026)", () => {
  /** Comme `profils`, mais un rang sur deux porte au bout un point presque confondu (profil mesuré dans la projection de GeoData). */
  function profilsAvecDoublons(largeur: number, profondeur: number, pas: number): PointTerrainLu[][] {
    return profils(largeur, profondeur, pas).map((rang, j) => {
      if (j % 2) return rang;
      const bout = rang[rang.length - 1]!;
      const [lon, lat] = depuisDessin(EMPL, largeur / 2 + 0.0002, (j * pas) - profondeur / 2);
      return [...rang.slice(0, -1), { ...bout }, { ...bout, lon, lat }];
    });
  }

  it("un point presque confondu au bout d'un rang est écarté : les comptes du chargement égalent ceux du plan", () => {
    const plan = planTerrainSite(EMPL, { largeur: 120, profondeur: 80, pas: 2, produit: "MNS" });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const rangs = profilsAvecDoublons(120, 80, 2);
    expect(rangs.reduce((n, r) => n + r.length, 0)).toBeGreaterThan(plan.points);
    const c = construireTerrainSite(EMPL, rangs, 277, 2);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.points).toBe(plan.points);
    expect(c.faces.length).toBe(plan.triangles);
    expect(c.lacunes).toBe(0);
  });

  it("la grille de cotes ne compte aucun point « dans une lacune » quand le terrain n'en a pas", () => {
    const c = construireTerrainSite(EMPL, profilsAvecDoublons(120, 80, 2), 277, 2);
    if (!c.ok) throw new Error("terrain");
    const info = { produit: "MNS" as const, largeur: 120, profondeur: 80, pas: 2, zero: 277, referenceVerticale: "EGM2008 (EPSG:3855)", systemeVertical: "EGM2008", sources: [SOURCE], points: c.points, lacunes: 0, triangles: c.faces.length, charge: "2026-12-04T12:00:00Z" };
    const m = poserTerrainSite(modeleVide(), c.faces, info, "Sursol · GeoData").modele;
    const g = poserGrilleCotesTerrain(m, 20);
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    expect(g.omises).toBe(0);
    expect(g.cotes).toBe(7 * 5);
  });

  it("les cotes de la grille lisent le zéro et le système vertical du terrain, pas l'Emplacement ni « NGF »", () => {
    const c = construireTerrainSite(EMPL, profils(20, 20, 2), 277, 2);
    if (!c.ok) throw new Error("terrain");
    const info = { produit: "MNS" as const, largeur: 20, profondeur: 20, pas: 2, zero: 277, referenceVerticale: "EGM2008 (EPSG:3855)", systemeVertical: "EGM2008", sources: [SOURCE], points: c.points, lacunes: 0, triangles: c.faces.length, charge: "2026-12-04T12:00:00Z" };
    const m = poserTerrainSite(modeleVide(), c.faces, info, "Sursol · GeoData").modele;
    const g = poserGrilleCotesTerrain(m, 10);
    if (!g.ok) throw new Error("grille");
    const cotes = Object.values(g.modele.annotations?.cotes ?? {});
    expect(cotes.length).toBeGreaterThan(0);
    const centre = cotes.find((k) => k.genre === "niveau" && Math.abs(k.point.x) < 1e-6 && Math.abs(k.point.y) < 1e-6)!;
    // Aucun Emplacement déclaré dans le modèle : la cote lit tout de même le zéro du terrain.
    expect(valeurCote(g.modele, centre)).toBeCloseTo(alt(0, 0), 6);
    const tx = texteCote(g.modele, centre, 2, ",");
    expect(tx.texte).toMatch(/EGM2008$/);
    expect(tx.texte).not.toMatch(/NGF/);
  });
});
