/**
 * Locaux venus de la Planche (IP-4b) : textes partagés par le plan, la fiche, les quantités et le CSV. La surface est
 * celle que Studio calcule ; la Planche garde la sienne, et l'écart se dit. Une hauteur absente reste « Non évalué ». Pur.
 */
import type { StudioDocument, StudioLocalMesure, StudioPoint } from "@parcours/atelier-model";
import { nombreEcran, NOMBRES } from "../../../lib/i18n";

const nombre = (v: number, d = 2): string => nombreEcran(v.toLocaleString(NOMBRES, { minimumFractionDigits: d, maximumFractionDigits: d }));
export const m2 = (v: number): string => `${nombre(v)} m²`;
export const metres = (v: number): string => `${nombre(v)} m`;
/** Un écart garde assez de décimales pour ne jamais s'écrire « 0,00 ». */
export const ecartM2 = (v: number): string => `${v > 0 ? "+" : "−"}${nombre(Math.abs(v), Math.abs(v) < 0.01 ? 3 : 2)} m²`;
export const compteLocaux = (n: number): string => (n > 1 ? `${n.toLocaleString(NOMBRES)} locaux` : "1 local");
export const ORIGINES_HAUTEUR = { declaree: "saisie dans la Planche", mesuree: "mesurée dans la Planche" } as const;

export interface GroupeLocaux { niveauId: string | null; locaux: StudioLocalMesure[]; surface: number; nonEvalues: number }
/** Locaux par niveau, dans l'ordre reçu ; le total ne compte que les surfaces évaluées, et dit combien manquent. */
export function parNiveau(l: readonly StudioLocalMesure[]): GroupeLocaux[] {
  const groupes = new Map<string | null, GroupeLocaux>();
  for (const x of l) {
    let g = groupes.get(x.niveauId);
    if (!g) groupes.set(x.niveauId, (g = { niveauId: x.niveauId, locaux: [], surface: 0, nonEvalues: 0 }));
    g.locaux.push(x);
    if (x.surface === null) g.nonEvalues++; else g.surface += x.surface;
  }
  return [...groupes.values()];
}

/**
 * Le plan montre-t-il des locaux de plusieurs niveaux ? Les pièces sont alors l'une sur l'autre : aucun nom ne s'écrit.
 * Un local sans niveau n'en ajoute pas un, un calque masqué ne compte pas.
 */
export function locauxSuperposes(doc: Pick<StudioDocument, "objects" | "layers">): boolean {
  const masques = new Set((doc.layers ?? []).filter((l) => !l.visible).map((l) => l.id));
  return new Set(doc.objects.flatMap((o) => (o.type === "polyline" && o.local && o.niveauId && !masques.has(o.layerId ?? "default") ? [o.niveauId] : []))).size > 1;
}

/** Taille du nom d'un local à l'écran (px), interligne, et place gardée autour du texte. */
export const TAILLE_NOM_PLAN = 11, LIGNE_NOM_PLAN = 1.25;
const MARGE = 2, GRILLE = 10;
const largeurTexte = (t: string): number => [...t].reduce((s, c) => s + (/[\p{Lu}\d]/u.test(c) ? 0.72 : 0.54), 0) * TAILLE_NOM_PLAN;

export type Segment = readonly [StudioPoint, StudioPoint];
export const segmentsDe = (anneaux: readonly (readonly StudioPoint[])[]): Segment[] => anneaux.flatMap((r) => r.map((p, i): Segment => [p, r[(i + 1) % r.length]!]));

/** Le segment touche-t-il le rectangle centré en `c` (Liang-Barsky) ? */
function touche([a, b]: Segment, c: StudioPoint, l: number, h: number): boolean {
  let debut = 0, fin = 1;
  for (const [d, q] of [[a.x - b.x, a.x - c.x + l / 2], [b.x - a.x, c.x + l / 2 - a.x], [a.y - b.y, a.y - c.y + h / 2], [b.y - a.y, c.y + h / 2 - a.y]] as const) {
    if (d === 0) { if (q < 0) return false; } else if (d < 0) debut = Math.max(debut, q / d); else fin = Math.min(fin, q / d);
  }
  return debut <= fin;
}
const dedans = (contour: readonly Segment[], p: StudioPoint): boolean => contour.filter(([a, b]) => a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)).length % 2 === 1;

export interface PieceAuPlan {
  /** Contour et vides du local. */
  contour: readonly Segment[];
  /** Ce qui est dessiné dans la pièce (murs, poteaux). */
  obstacles: readonly Segment[];
  /** Place préférée du nom. */
  centre: StudioPoint;
}
/**
 * Ce qui s'écrit dans un local à l'échelle affichée (`px` par mètre) : numéro, nom et surface quand ils tiennent, sinon le
 * numéro, sinon rien. Le texte ne touche ni le contour, ni un vide, ni un mur : au besoin, il se décale dans la pièce.
 */
export function ecrireLocal(l: { numero: string; nom: string; surface: string | null }, piece: PieceAuPlan, px: number): { lignes: string[]; centre: StudioPoint } | null {
  const fin = l.surface === null ? [] : [l.surface], entier = `${l.numero} ${l.nom}`.trim(), numero = l.numero.trim(), nom = l.nom.trim();
  const xs = piece.contour.map(([p]) => p.x), ys = piece.contour.map(([p]) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0, dy = Math.max(...ys) - y0;
  if (!(px > 0) || !piece.contour.length) return null;
  const traits = [...piece.contour, ...piece.obstacles.filter(([a, b]) => Math.max(a.x, b.x) >= x0 && Math.min(a.x, b.x) <= x0 + dx && Math.max(a.y, b.y) >= y0 && Math.min(a.y, b.y) <= y0 + dy)];
  const ecart = (p: StudioPoint) => Math.hypot(p.x - piece.centre.x, p.y - piece.centre.y);
  const places = Array.from({ length: (GRILLE - 1) ** 2 }, (_, i) => ({ x: x0 + (dx * (1 + (i % (GRILLE - 1)))) / GRILLE, y: y0 + (dy * (1 + Math.floor(i / (GRILLE - 1)))) / GRILLE })).sort((a, b) => ecart(a) - ecart(b));
  for (const lignes of [[entier, ...fin], ...(numero && nom ? [[numero, nom, ...fin], [numero, ...fin], [numero]] : [[entier]])]) {
    const largeur = (Math.max(...lignes.map(largeurTexte)) + 2 * MARGE) / px, hauteur = (lignes.length * LIGNE_NOM_PLAN * TAILLE_NOM_PLAN + 2 * MARGE) / px;
    if (!lignes[0] || largeur > dx || hauteur > dy) continue;
    const centre = [piece.centre, ...places].find((p) => dedans(piece.contour, p) && !traits.some((s) => touche(s, p, largeur, hauteur)));
    if (centre) return { lignes, centre };
  }
  return null;
}
