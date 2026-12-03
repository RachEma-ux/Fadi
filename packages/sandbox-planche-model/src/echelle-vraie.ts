/**
 * Échelle vraie à l'écran (C2, volet D, étape D1c : D7-F11-125). Pur : ni React, ni DOM.
 *
 * - Étalonnage : une fois par appareil, en ajustant un cadre aux bords d'une carte au format ID-1 (ISO/IEC 7810,
 *   85,60 × 53,98 mm) posée contre l'écran ; on en tire des pixels CSS par millimètre. C'est une préférence de
 *   l'appareil, gardée hors de la Planche (aucune donnée du modèle).
 * - Réglet : 100 mm papier gradués au millimètre, lus en centimètres papier et en mètres réels à l'échelle de la fenêtre
 *   placée sous lui ; hors de toute fenêtre, seule la lecture papier est donnée.
 */
import type { CompositionFeuille } from "./feuilles.js";

/** Carte au format ID-1 (ISO/IEC 7810) : dimensions en mm. */
export const CARTE_ID1 = { largeur: 85.6, hauteur: 53.98 } as const;
/** Pixels CSS par millimètre de la référence CSS (96 px par pouce) : valeur de départ avant étalonnage. */
export const PX_PAR_MM_CSS = 96 / 25.4;
/** Bornes de l'étalonnage (px CSS par mm) : au-delà, la mesure est refusée. */
export const PX_PAR_MM_MIN = 1;
export const PX_PAR_MM_MAX = 20;
/** Longueur du réglet (mm papier). */
export const REGLET_MM = 100;

export interface Etalonnage {
  /** Pixels CSS par millimètre de cet écran. */
  readonly pxParMm: number;
  /** Jour de l'étalonnage (AAAA-MM-JJ). */
  readonly date: string;
}

export function estEtalonnage(v: unknown): v is Etalonnage {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return Object.keys(e).every((k) => k === "pxParMm" || k === "date") && typeof e["pxParMm"] === "number" && Number.isFinite(e["pxParMm"]) && e["pxParMm"] >= PX_PAR_MM_MIN && e["pxParMm"] <= PX_PAR_MM_MAX && typeof e["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e["date"]);
}

/** Étalonnage tiré de la largeur (px CSS) du cadre ajusté à la carte ID-1 ; `null` hors bornes. */
export function etalonnageDepuisCarte(largeurPx: number, date: string): Etalonnage | null {
  const pxParMm = Math.round((largeurPx / CARTE_ID1.largeur) * 1000) / 1000;
  const e = { pxParMm, date };
  return estEtalonnage(e) ? e : null;
}

export interface GraduationReglet {
  /** Position sur le réglet (mm papier, 0 à REGLET_MM). */
  readonly mm: number;
  /** Longueur du trait : centimètre, demi-centimètre ou millimètre. */
  readonly genre: "cm" | "demi" | "mm";
  /** Pour les centimètres pairs : lecture en cm papier et, sous une fenêtre, en m réels. */
  readonly cm?: number;
  readonly metres?: number;
}

/** Graduations du réglet ; `echelle` = dénominateur de la fenêtre sous le réglet, ou `null` hors fenêtre. */
export function graduationsReglet(echelle: number | null): GraduationReglet[] {
  const g: GraduationReglet[] = [];
  for (let mm = 0; mm <= REGLET_MM; mm++) {
    const genre = mm % 10 === 0 ? "cm" : mm % 5 === 0 ? "demi" : "mm";
    if (genre === "cm" && (mm / 10) % 2 === 0) g.push({ mm, genre, cm: mm / 10, ...(echelle ? { metres: lectureMetres(mm, echelle) } : {}) });
    else g.push({ mm, genre });
  }
  return g;
}

/** Longueur réelle (m) d'une longueur papier (mm) à l'échelle 1:`echelle`, arrondie au millimètre. */
export function lectureMetres(mmPapier: number, echelle: number): number {
  return Math.round(mmPapier * echelle) / 1000;
}

/** Fenêtre non vide sous un point de la feuille (mm papier), la plus haute dans l'ordre de pose ; sinon `null`. */
export function fenetreSousPoint(c: CompositionFeuille, x: number, y: number): CompositionFeuille["fenetres"][number] | null {
  for (let i = c.fenetres.length - 1; i >= 0; i--) {
    const w = c.fenetres[i]!;
    if (!w.vide && x >= w.x && x <= w.x + w.largeur && y >= w.y && y <= w.y + w.hauteur) return w;
  }
  return null;
}
