/**
 * Compute Engine, lot B8.1 (CE-08) : caractérisation de l'image d'un champ GeoData (`imageGrille`), écrite avant le calcul
 * hors du fil principal et vraie avant comme après. L'empreinte des octets ne change qu'avec une nouvelle version de
 * l'algorithme (`VERSION_CHAMP_IMAGE`). Grilles synthétiques d'essai : aucune donnée de projet.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { grilleDuPas, grilleTypeeDuPas, imageGrille, imageGrilleTypee } from "./champs-ops";
import type { GrilleServie, PasServi } from "./client";
import { VERSION_CHAMP_IMAGE } from "./champ-image-traitements";

const grille = (width: number, height: number, values: (number | null)[] | null, mask?: boolean[]): GrilleServie =>
  ({ x0: -7, y0: 33, dx: 0.5, dy: 0.5, width, height, values, ...(mask ? { mask } : {}) }) as GrilleServie;
const PAS_a74982010cdbf37a088d7ca4b16774f82c3bbcfaf2ecfdefc6c33680d22de32bAIRE: PasServi = { instant: "2026-01-01T00:00:00Z", grille: grille(4, 3, [0, 1, 2, 3, null, 5, Number.NaN, 7, 8, 9, 10, 11], [true, true, true, true, true, true, true, false, true, true, true, true]) };
const PAS_ffb7da74c13545f944c4d4d26a44c57366157987461aa15a78efce06aeedbc49ORIEL: PasServi = { instant: "2026-01-01T01:00:00Z", u: grille(3, 2, [3, 0, null, 1, 2, 5]), v: grille(3, 2, [4, 1, 2, 1, null, 12]) };
const BORNES = { min: 0, max: 13 };
const empreinte = (o: { rgba: Uint8ClampedArray } | null) => (o ? createHash("sha256").update(o.rgba).digest("hex") : null);

/** Octets figés par version de l'algorithme : une ligne par version, jamais réécrite. S'ils changent, changer la version. */
const OCTETS: Record<string, { scalaire: string; vectoriel: string }> = {
  "1": {
    scalaire: "29623cef0a39e5f3ebaecea95615498f26a8ffd05cd1f45b8dc4423ee2e9f57d",
    vectoriel: "3b3bb4f321b86ac713b286eb184698a63fa2bded001d6f5a21b3cee6d7d69ac5",
  },
  // La personnalisation de la rampe (2) et son interpolation en lumière linéaire (3)
  // conservent la rampe native, y compris les valeurs masquées des deux grilles.
  "2": {
    scalaire: "29623cef0a39e5f3ebaecea95615498f26a8ffd05cd1f45b8dc4423ee2e9f57d",
    vectoriel: "3b3bb4f321b86ac713b286eb184698a63fa2bded001d6f5a21b3cee6d7d69ac5",
  },
  "3": {
    scalaire: "29623cef0a39e5f3ebaecea95615498f26a8ffd05cd1f45b8dc4423ee2e9f57d",
    vectoriel: "3b3bb4f321b86ac713b286eb184698a63fa2bded001d6f5a21b3cee6d7d69ac5",
  },
  // Lignes régulières en Web Mercator et deux pixels par intervalle : l'image suit la projection de la carte.
  "4": {
    scalaire: "541a31bc207928eb6ee339080b533f0e9643e4efb8f5bd5b34b9a0adbe37a9a9",
    vectoriel: "a7a02fc96ab7b4a0d0cb86332f5e0e28ba3304de90b2a71f67bacb505623d84d",
  },
  // Pixel plein : la carte a la couleur exacte de la légende et de Studio 05, l'opacité ne vient que du calque (E57).
  "5": {
    scalaire: "a74982010cdbf37a088d7ca4b16774f82c3bbcfaf2ecfdefc6c33680d22de32b",
    vectoriel: "ffb7da74c13545f944c4d4d26a44c57366157987461aa15a78efce06aeedbc49",
  },
};

describe("B8.1 — image d'un champ, caractérisation", () => {
  it("octets figés d'imageGrille pour la version annoncée (VERSION_CHAMP_IMAGE) : valeur absente, non finie ou masquée transparente, nord en haut", () => {
    const s = imageGrille(grilleDuPas(PAS_a74982010cdbf37a088d7ca4b16774f82c3bbcfaf2ecfdefc6c33680d22de32bAIRE), BORNES)!;
    // Deux pixels par intervalle entre deux nœuds. Ligne 0 de l'image = nord ; nœud (0,0) de la grille = début de la dernière.
    expect([s.largeur, s.hauteur]).toEqual([6, 4]);
    expect([...s.rgba.slice(3 * 6 * 4, 3 * 6 * 4 + 4)]).toEqual([247, 244, 214, 255]);
    for (const c of [0, 3, 4, 5]) expect(s.rgba[(1 * 6 + c) * 4 + 3]).toBe(0);
    // Version 5 : mêmes couleurs que la 4, pixel plein au lieu de 200 sur 255.
    expect(empreinte({ rgba: s.rgba.map((o, i) => (i % 4 === 3 && o === 255 ? 200 : o)) })).toBe(OCTETS["4"]!.scalaire);
    expect(empreinte(s)).toBe(OCTETS[VERSION_CHAMP_IMAGE]?.scalaire);
    const v = imageGrille(grilleDuPas(PAS_ffb7da74c13545f944c4d4d26a44c57366157987461aa15a78efce06aeedbc49ORIEL), BORNES)!;
    expect(empreinte(v)).toBe(OCTETS[VERSION_CHAMP_IMAGE]?.vectoriel);
    expect(imageGrille(grille(2, 2, [5, 5, 5, 5]), { min: 5, max: 5 })!.rgba[3]).toBe(255);
    expect(imageGrille(grille(2, 2, null), BORNES)).toBeNull();
  });


  it("B8.1-c : la grille typée (NaN pour une valeur absente, masque 0/1) donne les mêmes octets qu'imageGrille", () => {
    const valeurs = [0, Number.POSITIVE_INFINITY, null, -3, 2.5, Number.NaN];
    const cas: PasServi[] = [PAS_a74982010cdbf37a088d7ca4b16774f82c3bbcfaf2ecfdefc6c33680d22de32bAIRE, PAS_ffb7da74c13545f944c4d4d26a44c57366157987461aa15a78efce06aeedbc49ORIEL, { instant: "x", grille: grille(3, 2, valeurs, [true, true, false, true, true, true]) }, { instant: "y", grille: grille(2, 2, null) }];
    for (const p of cas) {
      const typee = grilleTypeeDuPas(p);
      expect(empreinte(imageGrilleTypee(typee, BORNES))).toBe(empreinte(imageGrille(grilleDuPas(p), BORNES)));
    }
    expect(Number.isNaN(grilleTypeeDuPas(cas[2]!).values![2])).toBe(true);
    expect(empreinte(imageGrilleTypee(grilleTypeeDuPas({ instant: "z", grille: grille(2, 2, [5, 5, 5, 5]) }), { min: 5, max: 5 }))).toBe(empreinte(imageGrille(grille(2, 2, [5, 5, 5, 5]), { min: 5, max: 5 })));
  });
});
