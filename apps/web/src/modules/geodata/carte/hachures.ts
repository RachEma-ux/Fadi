/**
 * Hachures choisies pour une couche (GEO-048) : un même tracé sert la carte, la légende, la galerie et l'image exportée.
 * Tuile de 8 pixels qui se raccorde à elle-même.
 */
import { COULEUR_HACHURES, type MotifHachures } from "@parcours/geodata-model";

export const COTE_HACHURES = 8;
/** Diagonales débordantes : elles se rejoignent d'une tuile à l'autre. */
export const DIAGONALES = {
  obliques: ["M-2 10L10 -2", "M-2 2L2 -2", "M6 10L10 6"],
  croisees: ["M-2 10L10 -2", "M-2 2L2 -2", "M6 10L10 6", "M-2 -2L10 10", "M6 -2L10 2", "M-2 6L2 10"],
  points: [],
} as const satisfies Record<MotifHachures, readonly string[]>;

/** Toile d'une tuile de hachures ; `echelle` : pixels de l'image par pixel de dessin. */
export function toileHachures(motif: MotifHachures, couleur: string, echelle = 1): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = Math.max(1, Math.round(COTE_HACHURES * echelle));
  const g = c.getContext("2d")!;
  g.scale(c.width / COTE_HACHURES, c.height / COTE_HACHURES);
  g.strokeStyle = g.fillStyle = couleur;
  g.lineWidth = 1.2;
  for (const d of DIAGONALES[motif]) g.stroke(new Path2D(d));
  if (motif === "points") { g.beginPath(); g.arc(4, 4, 1.3, 0, 2 * Math.PI); g.fill(); }
  return c;
}

export function imageHachures(motif: MotifHachures, trait: string | undefined): { cle: string; image(): ImageData } {
  const couleur = (trait ?? COULEUR_HACHURES).toLowerCase();
  return {
    cle: `gd-hachures-${motif}-${couleur.slice(1)}`,
    image: () => { const c = toileHachures(motif, couleur); return c.getContext("2d")!.getImageData(0, 0, c.width, c.height); },
  };
}
