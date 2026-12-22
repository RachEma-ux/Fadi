import { studioSignedArea } from "../courbes.js";
import type { StudioPoint } from "../noyau/types.js";

/**
 * Surface nette d'une dalle dont les vides se touchent (IP-1b) : deux vides mitoyens laissent entre eux une paroi
 * d'épaisseur nulle, un maillage ouvert et un profil IFC invalide. La réunion coupe chaque côté aux sommets qu'il porte,
 * retire les côtés parcourus dans les deux sens (la paroi nulle) et relit les anneaux restants. Aucun point n'est
 * inventé : la réunion ne garde que des sommets existants, et l'aire nette est contrôlée. Pur.
 */

/** Deux points à moins d'un micromètre sont le même : borne technique, sous toute précision de saisie. */
const CONTACT = 1e-6;

export type MotifVidesDalle =
  /** Deux anneaux se touchent en un point : la matière s'y pince, aucun contour simple ne la décrit. */
  | "coin"
  /** Les vides réunis isolent un morceau de dalle : ce n'est plus une seule dalle. */
  | "ilot"
  /** Vide superposé, hors du contour, ou aire qui ne se retrouve pas. */
  | "aire";

export interface SurfaceNette {
  /** Anneaux de la surface nette : pleins en sens trigonométrique, vides en sens horaire. */
  anneaux: StudioPoint[][];
  /** Vides ou contour effectivement réunis. */
  reunis: boolean;
  /** Pourquoi la surface n'est pas un contour simple percé de vides disjoints ; null : elle l'est. */
  motif: MotifVidesDalle | null;
}

const oriente = (r: readonly StudioPoint[], direct: boolean): StudioPoint[] => ((studioSignedArea(r) > 0) === direct ? [...r] : [...r].reverse());

/** Paramètre de `p` sur le segment `a` → `b` s'il est posé strictement dessus, sinon null. */
function surCote(p: StudioPoint, a: StudioPoint, b: StudioPoint): number | null {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
  if (l <= CONTACT) return null;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l;
  if (t <= CONTACT || t >= l - CONTACT || Math.abs(dx * (p.y - a.y) - dy * (p.x - a.x)) / l > CONTACT) return null;
  return t;
}

const boite = (r: readonly StudioPoint[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
};

function seTouchent(a: readonly StudioPoint[], b: readonly StudioPoint[]): boolean {
  const touche = (r: readonly StudioPoint[], s: readonly StudioPoint[]) => r.some((p) => s.some((q, i) => Math.hypot(p.x - q.x, p.y - q.y) <= CONTACT || surCote(p, q, s[(i + 1) % s.length]!) !== null));
  return touche(a, b) || touche(b, a);
}

export function surfaceNetteDalle(contour: readonly StudioPoint[], vides: readonly (readonly StudioPoint[])[]): SurfaceNette {
  const anneaux = [oriente(contour, true), ...vides.map((v) => oriente(v, false))];
  const boites = anneaux.map(boite);
  const proches = (i: number, j: number) => { const a = boites[i]!, b = boites[j]!; return a.x0 <= b.x1 + CONTACT && b.x0 <= a.x1 + CONTACT && a.y0 <= b.y1 + CONTACT && b.y0 <= a.y1 + CONTACT; };
  const mitoyens = new Set<number>();
  for (let i = 1; i < anneaux.length; i++) for (let j = 0; j < i; j++) if (proches(i, j) && seTouchent(anneaux[i]!, anneaux[j]!)) { mitoyens.add(i); mitoyens.add(j); }
  if (!mitoyens.size) return { anneaux, reunis: false, motif: null };

  // Sommets confondus ramenés à un seul point.
  const points: StudioPoint[] = [];
  const numero = (p: StudioPoint): number => {
    const i = points.findIndex((q) => Math.hypot(p.x - q.x, p.y - q.y) <= CONTACT);
    return i >= 0 ? i : points.push(p) - 1;
  };
  const suites = [...mitoyens].sort((a, b) => a - b).map((i) => anneaux[i]!.map(numero));
  // Côtés orientés, coupés aux sommets qu'ils portent ; un côté parcouru dans les deux sens est une paroi nulle.
  const cotes = new Map<string, [number, number]>();
  for (const s of suites) for (let i = 0; i < s.length; i++) {
    const a = s[i]!, b = s[(i + 1) % s.length]!;
    if (a === b) continue;
    const sur = points.flatMap((p, n) => { const t = surCote(p, points[a]!, points[b]!); return t === null ? [] : [{ n, t }]; }).sort((u, v) => u.t - v.t);
    const chaine = [a, ...sur.map((x) => x.n), b];
    for (let k = 0; k + 1 < chaine.length; k++) {
      const p = chaine[k]!, q = chaine[k + 1]!;
      if (!cotes.delete(`${q}>${p}`)) cotes.set(`${p}>${q}`, [p, q]);
    }
  }
  const sorties = new Map<number, number[]>();
  for (const [p, q] of cotes.values()) { const l = sorties.get(p); if (l) l.push(q); else sorties.set(p, [q]); }
  let motif: MotifVidesDalle | null = [...sorties.values()].some((l) => l.length > 1) ? "coin" : null;

  const relus: StudioPoint[][] = [];
  for (const depart of sorties.keys()) while (sorties.get(depart)?.length) {
    const boucle: number[] = [];
    for (let p = depart, garde = cotes.size + 1; garde > 0; garde--) {
      const q = sorties.get(p)?.pop();
      if (q === undefined) break;
      boucle.push(p);
      p = q;
      // Une boucle se ferme dès qu'elle repasse par un de ses sommets : aucun anneau ne se touche lui-même.
      const retour = boucle.indexOf(p);
      if (retour >= 0) { relus.push(boucle.splice(retour).map((n) => points[n]!)); if (!boucle.length) break; }
    }
  }
  // Un sommet aligné entre ses deux voisins ne décrit rien : la réunion ne garde que les angles.
  const reduits = relus.map((r) => { const g = [...r]; for (let i = 0; i < g.length && g.length > 3;) { if (surCote(g[i]!, g[(i + g.length - 1) % g.length]!, g[(i + 1) % g.length]!) !== null) g.splice(i, 1); else i++; } return g; })
    .filter((r) => r.length >= 3);
  const tous = [...reduits, ...anneaux.filter((_, i) => !mitoyens.has(i))].sort((a, b) => studioSignedArea(b) - studioSignedArea(a));
  const somme = (l: readonly StudioPoint[][]) => l.reduce((s, r) => s + studioSignedArea(r), 0);
  const attendue = somme(anneaux), perimetre = anneaux.reduce((s, r) => s + r.reduce((t, p, i) => t + Math.hypot(r[(i + 1) % r.length]!.x - p.x, r[(i + 1) % r.length]!.y - p.y), 0), 0);
  if (Math.abs(somme(tous) - attendue) > Math.max(CONTACT * perimetre, 1e-9)) motif = "aire";
  else if (!motif && tous.filter((r) => studioSignedArea(r) > 0).length !== 1) motif = "ilot";
  return { anneaux: tous, reunis: true, motif };
}
