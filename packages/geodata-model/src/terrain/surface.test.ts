import { describe, expect, it } from "vitest";
import type { DroitsVersion } from "../droits.js";
import {
  cleSurface, facteurMinimal, FORMAT_SURFACE_TERRAIN, grilleLocaleSurface, lireDemandeSurface, motifLienFerme, PLAFOND_POINTS_SURFACE, verifierRecuSurface,
  type DemandeSurface, type EtatLienRelief, type RecuSurface,
} from "./surface.js";
import { positionLocaleSurface, volumeExtrudable } from "./contexte-surface.js";

const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "inconnu", partage: "inconnu", telechargement: "inconnu", export: "inconnu" } as DroitsVersion;
const demande: DemandeSurface = { versionId: "relief-temoin", empreinte: "a".repeat(64), produit: "MNT", emprise: [1, 2, 3, 4], facteur: 2 };
const recu = (o: Partial<RecuSurface> = {}): RecuSurface => ({
  format: FORMAT_SURFACE_TERRAIN, versionId: demande.versionId, empreinte: demande.empreinte, produit: "MNT", droits, srid: 2056, geographique: false,
  referenceVerticale: { statut: "non-declaree", indice: null } as unknown as RecuSurface["referenceVerticale"], unite: "m",
  grille: { largeur: 3, hauteur: 2, origine: [100, 200], pas: [1, 1], facteur: 2 },
  valeurs: [0, 1, null, 3, 4, 5], couverture: { valides: 5, lues: 6 },
  pas: { metres: 1, declare: { valeur: 1, unite: "m" } }, precision: { declareeM: null, mesureeM: null },
  provenance: { titre: "Relief témoin", attribution: "Témoin", licence: "Témoin", date: null, doi: null, publieeLe: "2026-12-25T00:00:00.000Z", etiquette: null },
  cle: cleSurface(demande, 2056, droits), ...o,
});

describe("surface de terrain (SRC-4e)", () => {
  it("lit une demande complète et refuse tout ce qui manque, dépasse ou n'est pas connu", () => {
    expect(lireDemandeSurface({ ...demande })).toEqual({ ok: true, valeur: demande });
    for (const faux of [null, [], { ...demande, versionId: " " }, { ...demande, empreinte: undefined }, { ...demande, empreinte: "A".repeat(64) },
      { ...demande, produit: "MNE" }, { ...demande, facteur: 0 }, { ...demande, facteur: 1.5 }, { ...demande, facteur: "2" },
      { ...demande, emprise: [3, 2, 1, 4] }, { ...demande, emprise: [1, 2, 3] }, { ...demande, emprise: [1, 2, 3, 91] }, { ...demande, emprise: [1, 2, 3, NaN] },
      { ...demande, repli: true }]) expect(lireDemandeSurface(faux).ok, JSON.stringify(faux)).toBe(false);
  });

  it("choisit le plus petit facteur entier qui tient le plafond", () => {
    expect(facteurMinimal(200, 200)).toBe(1);
    expect(facteurMinimal(201, 200)).toBe(2);
    for (const [l, h] of [[3601, 3601], [40_001, 1], [397, 361]] as const) {
      const f = facteurMinimal(l, h);
      expect(Math.ceil(l / f) * Math.ceil(h / f)).toBeLessThanOrEqual(PLAFOND_POINTS_SURFACE);
      expect(Math.ceil(l / (f - 1)) * Math.ceil(h / (f - 1))).toBeGreaterThan(PLAFOND_POINTS_SURFACE);
    }
  });

  it("n'accepte qu'un reçu qui répond exactement à la demande", () => {
    expect(verifierRecuSurface(recu(), demande)).toMatchObject({ ok: true });
    const refus = (o: object, d = demande) => { const r = verifierRecuSurface({ ...recu(), ...o }, d); return r.ok ? null : r.motif; };
    expect(refus({ format: "geodata.autre/1" })).toBe("format");
    expect(refus({ versionId: "autre" })).toBe("version");
    expect(refus({ empreinte: "b".repeat(64) })).toBe("version");
    expect(refus({ produit: "MNS" })).toBe("version");
    expect(refus({ cle: "0".repeat(64) })).toBe("version");
    expect(refus({}, { ...demande, emprise: [1, 2, 3, 5] })).toBe("version");
    expect(refus({ droits: { ...droits, calcul: "inconnu" } })).toBe("droits");
    expect(refus({}, { ...demande, facteur: 3 })).toBe("grille");
    expect(refus({ grille: { ...recu().grille, largeur: PLAFOND_POINTS_SURFACE } })).toBe("plafond");
    expect(refus({ valeurs: [0, 1, null, 3, 4] })).toBe("valeurs");
    expect(refus({ valeurs: [0, 1, 0, 3, 4, 5] })).toBe("valeurs");
    expect(refus({ valeurs: Array(6).fill(null), couverture: { valides: 0, lues: 6 } })).toBe("valeurs");
  });

  it("la clé suit la version, l'emprise, le facteur et les droits", () => {
    const cle = cleSurface(demande, 2056, droits);
    expect(cleSurface({ ...demande }, 2056, { ...droits })).toBe(cle);
    for (const autre of [cleSurface({ ...demande, facteur: 3 }, 2056, droits), cleSurface({ ...demande, emprise: [1, 2, 3, 5] }, 2056, droits),
      cleSurface({ ...demande, empreinte: "b".repeat(64) }, 2056, droits), cleSurface(demande, 4326, droits), cleSurface(demande, 2056, { ...droits, partage: "autorise" })]) {
      expect(autre).not.toBe(cle);
    }
  });

  it("pose la grille en mètres, nord en haut ; une lacune reste une lacune et zéro reste une altitude", () => {
    const g = grilleLocaleSurface(recu());
    expect(g).toEqual([
      [{ x: -2, y: 1, z: 0 }, { x: 0, y: 1, z: 1 }, null],
      [{ x: -2, y: -1, z: 3 }, { x: 0, y: -1, z: 4 }, { x: 2, y: -1, z: 5 }],
    ]);
    // Repère géographique : un degré de longitude à 60° de latitude vaut environ la moitié d'un degré de latitude.
    const degres = grilleLocaleSurface(recu({ geographique: true, srid: 4326, grille: { ...recu().grille, origine: [10, 60.002], pas: [0.001, 0.001], facteur: 2 } }));
    const dx = degres[1]![1]!.x - degres[1]![0]!.x, dy = degres[0]![0]!.y - degres[1]![0]!.y;
    expect(dx / dy).toBeCloseTo(0.5, 2);
    expect(dy).toBeGreaterThan(222);
    expect(dy).toBeLessThan(224);
  });
});

describe("lien entre une donnée et son relief (SRC-173)", () => {
  const ouvert: EtatLienRelief = {
    retire: false, empreinteLiee: "a".repeat(64), couche: { publiee: true, consultable: true },
    relief: { etat: "publie", droits, distant: false, empreinteCourante: "a".repeat(64) },
  };
  it("reste ouvert tant que rien n'a changé, et se ferme de lui-même avec son motif", () => {
    expect(motifLienFerme(ouvert)).toBeNull();
    const relief = (o: Partial<EtatLienRelief["relief"]>) => motifLienFerme({ ...ouvert, relief: { ...ouvert.relief, ...o } });
    expect(motifLienFerme({ ...ouvert, retire: true })).toBe("lien-retire");
    expect(motifLienFerme({ ...ouvert, couche: { publiee: false, consultable: false } })).toBe("couche-retiree");
    expect(motifLienFerme({ ...ouvert, couche: { publiee: true, consultable: false } })).toBe("couche-droit");
    expect(relief({ etat: "retire" })).toBe("relief-retire");
    expect(relief({ etat: "remplace" })).toBe("relief-remplace");
    expect(relief({ etat: "quarantaine" })).toBe("relief-indisponible");
    expect(relief({ droits: { ...droits, calcul: "inconnu" } })).toBe("relief-droit");
    expect(relief({ droits: { ...droits, consultation: "refuse" } })).toBe("relief-droit");
    expect(relief({ distant: true })).toBe("relief-fichier");
    expect(relief({ empreinteCourante: null })).toBe("relief-fichier");
    expect(relief({ empreinteCourante: "b".repeat(64) })).toBe("relief-fichier");
  });
});

describe("PLA-110 — position native vers les mètres locaux de la surface", () => {
  it.each([[1, false], [3, false], [2, true]] as const)("le centre d'une cellule lue tombe sur son point (facteur %i, géographique %s)", (facteur, geographique) => {
    const grille = { largeur: 4, hauteur: 3, origine: [10, 45] as const, pas: (geographique ? [0.001, 0.002] : [5, 2]) as [number, number], facteur };
    const r = { grille, geographique, valeurs: Array.from({ length: 12 }, (_, i) => i) } as unknown as RecuSurface;
    const points = grilleLocaleSurface(r);
    for (const [l, c] of [[0, 0], [2, 3], [1, 2]] as const) {
      const p = positionLocaleSurface(r, [10 + (c * facteur + 0.5) * grille.pas[0], 45 - (l * facteur + 0.5) * grille.pas[1]]);
      expect(p.x).toBeCloseTo(points[l]![c]!.x, 6);
      expect(p.y).toBeCloseTo(points[l]![c]!.y, 6);
    }
  });
  it("un volume s'extrude seulement entre deux cotes relevées", () => {
    const v = (bas: number | null, haut: number | null) => volumeExtrudable({ id: "a", contour: [], bas, haut });
    expect([v(0, 3), v(null, 3), v(0, null), v(3, 3)]).toEqual([true, false, false, false]);
  });
});
