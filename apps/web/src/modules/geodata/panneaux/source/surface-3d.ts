/**
 * Géométrie de la vue 3D de Source (SRC-169, SRC-168), sans moteur ni DOM : le reçu contrôlé devient un maillage en mètres
 * locaux, par le noyau commun de terrain. Une cellule sans valeur reste un trou. La couleur et l'exagération verticale
 * n'entrent pas ici : les changer ne refait pas ce maillage.
 */
import { couleurContinue, grilleLocaleSurface, PALETTE_ALTITUDE, PALETTE_PENTE, PLAFOND_POINTS_SURFACE, type RecuSurface, type ThemeContexte } from "@parcours/geodata-model";
import { maillerTerrain } from "../../../../lib/moteur-3d/terrain-multiechelle";

/** Teinte de chaque thème du contexte, prise dans les palettes du module ; la liste porte la même, avec son nom. */
export const COULEURS_CONTEXTE: Readonly<Record<ThemeContexte, string>> = {
  bati: PALETTE_ALTITUDE[6], routes: PALETTE_ALTITUDE[5], vegetation: PALETTE_ALTITUDE[0], "modeles-importes": PALETTE_PENTE[2],
};

export interface MaillageSurface {
  /** x est, y nord, z altitude moins `altitudeBase` ; mètres. */
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly min: number;
  readonly max: number;
  /** Altitude posée à z = 0, dans la référence verticale publiée. */
  readonly altitudeBase: number;
}

export function maillerSurface(recu: RecuSurface): MaillageSurface | null {
  const { largeur, hauteur } = recu.grille;
  const r = maillerTerrain(grilleLocaleSurface(recu), { cellulesParTuile: Math.max(largeur, hauteur, 2) - 1, tuiles: [{ colonne: 0, ligne: 0, pas: 1 }] }, PLAFOND_POINTS_SURFACE);
  const tuile = r.ok ? r.tuiles[0] : undefined;
  if (!tuile?.indices.length) return null;
  let min = Infinity, max = -Infinity;
  for (let i = 2; i < tuile.positions.length; i += 3) { min = Math.min(min, tuile.positions[i]!); max = Math.max(max, tuile.positions[i]!); }
  const positions = new Float32Array(tuile.positions.length);
  for (let i = 0; i < positions.length; i++) positions[i] = tuile.positions[i]! - (i % 3 === 2 ? min : 0);
  return { positions, indices: tuile.indices, min, max, altitudeBase: min };
}

/** Une couleur sRVB (0 à 1) par sommet, selon l'altitude lue et la palette de la légende. */
export function couleursAltitude(m: MaillageSurface): Float32Array {
  const couleurs = new Float32Array(m.positions.length);
  for (let i = 0; i < m.positions.length; i += 3) {
    const [r, g, b] = couleurContinue(m.positions[i + 2]! + m.altitudeBase, m.min, m.max, PALETTE_ALTITUDE);
    couleurs[i] = r / 255; couleurs[i + 1] = g / 255; couleurs[i + 2] = b / 255;
  }
  return couleurs;
}
