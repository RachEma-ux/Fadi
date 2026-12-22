/**
 * Murs qui se recouvrent : la matière commune à deux murs serait comptée deux fois dans leur surface. Rien n'est déduit
 * en silence : jusqu'à `RECOUVREMENT_ADMIS`, chaque mur garde sa surface et le métré dit ce qui compte deux fois ;
 * au-delà, le mur n'est pas évalué. Les corps sont comparés tels qu'ils sont, dessinés ou reçus : le même dessin exporté
 * puis reçu donne la même réponse. Pur : ni React, ni DOM.
 */
import { appliquer, composer, IDENTITE, positionsFace, type Contexte, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";

/** Part de la surface d'un mur que d'autres murs peuvent recouvrir sans qu'elle cesse d'être évaluée (choix du produit, écrit à l'écran). */
export const RECOUVREMENT_ADMIS = 0.03;
/** Bornes techniques : occurrences parcourues, puis pas de comparaison. Au-delà, aucun mur n'est dit sans recouvrement. */
const OCCURRENCES_MAX = 200_000, PAS_MAX = 2e8;
/** Écart (m) sous lequel deux murs se touchent sans se recouvrir, et surface commune (m²) négligée. */
const CONTACT = 1e-4, NEGLIGEABLE = 1e-4;

export interface MurMesure { readonly nette: number; readonly epaisseur: number }
interface Corps extends MurMesure {
  readonly id: Id;
  readonly W: Matrice4;
  /** Boucles des faces, dans le monde. */
  readonly faces: readonly (readonly (readonly Vec3[])[])[];
  readonly min: Vec3;
  readonly max: Vec3;
}
type Segment = readonly [x0: number, y0: number, x1: number, y1: number];

/** Coupe d'un corps à une hauteur où il n'a aucun sommet : ses bords, réduits à la bande [x0, x1]. */
function coupe(c: Corps, z: number, x0: number, x1: number): Segment[] {
  const bords: Segment[] = [];
  for (const boucles of c.faces) {
    const p: (readonly [number, number])[] = [];
    for (const b of boucles) for (let i = 0; i < b.length; i++) {
      const u = b[i]!, v = b[(i + 1) % b.length]!;
      if (u.z < z === v.z < z) continue;
      const t = (z - u.z) / (v.z - u.z);
      p.push([u.x + t * (v.x - u.x), u.y + t * (v.y - u.y)]);
    }
    p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let i = 0; i + 1 < p.length; i += 2) {
      const [a, b] = [p[i]!, p[i + 1]!];
      if (b[0] > x0 && a[0] < x1 && b[0] > a[0]) bords.push([a[0], a[1], b[0], b[1]]);
    }
  }
  return bords;
}
const y = (s: Segment, x: number): number => s[1] + ((x - s[0]) * (s[3] - s[1])) / (s[2] - s[0]);
/** Aire commune à deux coupes, bande par bande entre deux sommets ou croisements : exacte pour des bords droits. */
function aireCommune(a: readonly Segment[], b: readonly Segment[], x0: number, x1: number): number {
  const xs = [x0, x1];
  for (const s of [...a, ...b]) xs.push(s[0], s[2]);
  for (const s of a) for (const t of b) {
    const g = Math.max(s[0], t[0]), d = Math.min(s[2], t[2]);
    if (d <= g) continue;
    const u = y(s, g) - y(t, g), v = y(s, d) - y(t, d);
    if (u * v < 0) xs.push(g + ((d - g) * u) / (u - v));
  }
  const bandes = xs.filter((x) => x >= x0 && x <= x1).sort((p, q) => p - q);
  const dedans = (bords: readonly Segment[], x: number) => bords.filter((s) => s[0] < x && s[2] > x).map((s) => y(s, x)).sort((p, q) => p - q);
  let aire = 0;
  for (let k = 0; k + 1 < bandes.length; k++) {
    const l = bandes[k + 1]! - bandes[k]!;
    if (l < 1e-9) continue;
    const x = bandes[k]! + l / 2, ya = dedans(a, x), yb = dedans(b, x);
    for (let i = 0; i + 1 < ya.length; i += 2) for (let j = 0; j + 1 < yb.length; j += 2)
      aire += l * Math.max(0, Math.min(ya[i + 1]!, yb[j + 1]!) - Math.max(ya[i]!, yb[j]!));
  }
  return aire;
}
/** Volume commun à deux corps (m³), coupe par coupe entre leurs niveaux ; `pas` compte le travail. */
function volumeCommun(a: Corps, b: Corps, pas: (n: number) => void): number {
  const [x0, x1] = [Math.max(a.min.x, b.min.x), Math.min(a.max.x, b.max.x)];
  const [z0, z1] = [Math.max(a.min.z, b.min.z), Math.min(a.max.z, b.max.z)];
  const niveaux = [z0, z1];
  for (const c of [a, b]) for (const f of c.faces) for (const l of f) for (const p of l) if (p.z > z0 && p.z < z1) niveaux.push(p.z);
  niveaux.sort((p, q) => p - q);
  let v = 0;
  for (let i = 0; i + 1 < niveaux.length; i++) {
    const h = niveaux[i + 1]! - niveaux[i]!;
    if (h < 1e-6) continue;
    const z = niveaux[i]! + h / 2, sa = coupe(a, z, x0, x1), sb = coupe(b, z, x0, x1);
    pas(a.faces.length + b.faces.length + (sa.length + sb.length) ** 2);
    v += h * aireCommune(sa, sb, x0, x1);
  }
  return v;
}

/** Murs mesurés du modèle, où qu'ils soient rangés ; `null` : trop d'objets pour les parcourir. */
function corpsDesMurs(m: Modele, mesurer: (o: Occurrence, W: Matrice4) => MurMesure | null): Corps[] | null {
  const murs: Corps[] = [];
  let visites = 0;
  const lire = (c: Contexte, W: Matrice4): boolean => {
    for (const o of Object.values(c.occurrences)) {
      if (++visites > OCCURRENCES_MAX) return false;
      const d = m.definitions[o.definition];
      if (!d) continue;
      const T = composer(W, o.transformation), mesure = mesurer(o, T);
      if (!mesure) { if (!lire(d.contenu, T)) return false; continue; }
      const faces: Vec3[][][] = [];
      const relever = (x: Contexte, U: Matrice4): void => {
        for (const f of Object.values(x.faces)) {
          const p = positionsFace(x, f);
          faces.push([p.exterieur, ...p.trous].map((l) => l.map((q) => appliquer(U, q))));
        }
        for (const e of Object.values(x.occurrences)) { const g = m.definitions[e.definition]; if (g) { visites++; relever(g.contenu, composer(U, e.transformation)); } }
      };
      relever(d.contenu, T);
      const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
      for (const f of faces) for (const l of f) for (const p of l) for (const k of ["x", "y", "z"] as const) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
      if (faces.length) murs.push({ id: o.id, W: T, ...mesure, faces, min, max });
    }
    return true;
  };
  return lire(m.racine, IDENTITE) ? murs : null;
}

/** Surface (m²) qu'un mur a en commun avec un autre : entière chez les deux, sous le même numéro de paire. */
export interface PaireRecouverte { readonly paire: number; readonly surface: number }
/** Ce que des murs ont en commun : chaque paire une seule fois, même si ses deux murs sont là ; `hors` : l'un de ses murs n'y est pas. */
export function communDesMurs(murs: readonly (readonly PaireRecouverte[] | undefined)[]): { readonly n: number; readonly surface: number; readonly hors?: true } {
  const paires = new Map<number, { surface: number; murs: number }>();
  let n = 0;
  for (const ps of murs) {
    if (!ps?.length) continue;
    n++;
    for (const p of ps) paires.set(p.paire, { surface: p.surface, murs: (paires.get(p.paire)?.murs ?? 0) + 1 });
  }
  const l = [...paires.values()];
  return { n, surface: Math.round(l.reduce((s, p) => s + p.surface, 0) * 1e6) / 1e6, ...(l.some((p) => p.murs < 2) ? { hors: true as const } : {}) };
}
/**
 * Pour chaque mur mesuré : ce qu'il a en commun avec chacun des autres, ou « trop » quand les autres murs recouvrent plus
 * de `RECOUVREMENT_ADMIS` de sa surface. Un mur non évalué ne compte plus, sa paire non plus.
 */
export function recouvrementsMurs(m: Modele, mesurer: (o: Occurrence, W: Matrice4) => MurMesure | null): (id: Id, W: Matrice4) => readonly PaireRecouverte[] | "trop" {
  const murs = corpsDesMurs(m, mesurer);
  if (!murs) return () => "trop";
  const ordre = murs.map((_, i) => i).sort((a, b) => murs[a]!.min.x - murs[b]!.min.x);
  const part = murs.map(() => 0), paires: { readonly a: number; readonly b: number; readonly v: number }[] = [];
  let pas = 0;
  for (const [rang, a] of ordre.entries()) for (let k = rang + 1; k < ordre.length; k++) {
    const b = ordre[k]!, [p, q] = [murs[a]!, murs[b]!];
    if (++pas > PAS_MAX) return () => "trop";
    if (q.min.x > p.max.x - CONTACT) break;
    if ((["x", "y", "z"] as const).some((c) => Math.min(p.max[c], q.max[c]) - Math.max(p.min[c], q.min[c]) <= CONTACT)) continue;
    const v = volumeCommun(p, q, (n) => { pas += n; });
    if (v / Math.min(p.epaisseur, q.epaisseur) <= NEGLIGEABLE) continue;
    paires.push({ a, b, v });
    part[a]! += v / p.epaisseur;
    part[b]! += v / q.epaisseur;
  }
  const trop = murs.map((c, i) => part[i]! > RECOUVREMENT_ADMIS * c.nette);
  const communes = murs.map((): PaireRecouverte[] => []);
  for (const [paire, { a, b, v }] of paires.entries()) if (!trop[a] && !trop[b])
    for (const i of [a, b]) communes[i]!.push({ paire, surface: v / Math.max(murs[a]!.epaisseur, murs[b]!.epaisseur) });
  const parId = new Map<Id, number[]>();
  for (const [i, c] of murs.entries()) { const l = parId.get(c.id); if (l) l.push(i); else parId.set(c.id, [i]); }
  // Un même objet peut être placé plusieurs fois par des groupes répétés : sa place le distingue.
  const ecart = (i: number, W: Matrice4) => murs[i]!.W.reduce((s, x, k) => s + Math.abs(x - W[k]!), 0);
  return (id, W) => {
    const i = parId.get(id)?.reduce((x, y) => (ecart(y, W) < ecart(x, W) ? y : x));
    return i === undefined ? [] : trop[i] ? "trop" : communes[i]!;
  };
}
