/**
 * Murs qui se recouvrent : la matière commune à deux murs serait comptée deux fois dans leur surface. Rien n'est déduit
 * en silence : jusqu'à `RECOUVREMENT_ADMIS`, chaque mur garde sa surface et le métré dit ce qui compte deux fois ;
 * au-delà, le mur n'est pas évalué. Deux murs d'équerre superposés à leur seul coin ne sont pas
 * un doublon : le coin est compté une fois et partagé entre eux, comme s'ils étaient coupés, et le métré le dit. Les corps sont comparés tels qu'ils sont, dessinés ou reçus : le même dessin exporté
 * puis reçu donne la même réponse. Pur : ni React, ni DOM.
 */
import { appliquer, composer, IDENTITE, positionsFace, type Contexte, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";

/** Part de la surface d'un mur que d'autres murs peuvent recouvrir sans qu'elle cesse d'être évaluée (choix du produit, écrit à l'écran). */
export const RECOUVREMENT_ADMIS = 0.03;
/** Bornes techniques : occurrences parcourues, puis pas de comparaison. Au-delà, aucun mur n'est dit sans recouvrement. */
const OCCURRENCES_MAX = 200_000, PAS_MAX = 2e8;
/** Deux murs d'équerre, aux décimales d'un fichier près. */
const EQUERRE = 1e-3;
/** Écart (m) sous lequel deux murs se touchent sans se recouvrir, et surface commune (m²) négligée. */
const CONTACT = 1e-4, NEGLIGEABLE = 1e-4;

/** `direction` : celle de la longueur du mur, dans le monde ; `null` s'il tourne ou si elle est inconnue. */
export interface MurMesure { readonly nette: number; readonly epaisseur: number; readonly direction: Vec3 | null }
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
/** Aire commune à deux coupes, bande par bande entre deux sommets ou croisements : exacte pour des bords droits. `voir` reçoit les sommets de la partie commune. */
function aireCommune(a: readonly Segment[], b: readonly Segment[], x0: number, x1: number, voir: (x: number, y: number) => void): number {
  const xs = [x0, x1];
  for (const s of [...a, ...b]) xs.push(s[0], s[2]);
  for (const s of a) for (const t of b) {
    const g = Math.max(s[0], t[0]), d = Math.min(s[2], t[2]);
    if (d <= g) continue;
    const u = y(s, g) - y(t, g), v = y(s, d) - y(t, d);
    if (u * v < 0) xs.push(g + ((d - g) * u) / (u - v));
  }
  const bandes = xs.filter((x) => x >= x0 && x <= x1).sort((p, q) => p - q);
  const dedans = (bords: readonly Segment[], x: number) => bords.filter((s) => s[0] < x && s[2] > x).sort((p, q) => y(p, x) - y(q, x));
  let aire = 0;
  for (let k = 0; k + 1 < bandes.length; k++) {
    const l = bandes[k + 1]! - bandes[k]!;
    if (l < 1e-9) continue;
    const x = bandes[k]! + l / 2, ya = dedans(a, x), yb = dedans(b, x);
    for (let i = 0; i + 1 < ya.length; i += 2) for (let j = 0; j + 1 < yb.length; j += 2) {
      const haut = y(ya[i + 1]!, x) < y(yb[j + 1]!, x) ? ya[i + 1]! : yb[j + 1]!, bas = y(ya[i]!, x) > y(yb[j]!, x) ? ya[i]! : yb[j]!;
      const h = y(haut, x) - y(bas, x);
      if (h <= 0) continue;
      aire += l * h;
      if (h > CONTACT) for (const u of [bandes[k]!, bandes[k + 1]!]) { voir(u, y(haut, u)); voir(u, y(bas, u)); }
    }
  }
  return aire;
}
/** Volume commun à deux corps (m³), coupe par coupe entre leurs niveaux ; `pas` compte le travail. */
function volumeCommun(a: Corps, b: Corps, pas: (n: number) => void, voir: (x: number, y: number) => void): number {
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
    v += h * aireCommune(sa, sb, x0, x1, voir);
  }
  return v;
}

type Etendue = readonly [min: number, max: number];
const etendue = (d: Vec3, points: Iterable<{ readonly x: number; readonly y: number }>): Etendue => {
  let [min, max] = [Infinity, -Infinity];
  for (const p of points) { const s = p.x * d.x + p.y * d.y; min = Math.min(min, s); max = Math.max(max, s); }
  return [min, max];
};
/**
 * La partie commune n'est-elle que le coin de deux murs d'équerre ? Le long de chacun, elle ne dépasse pas l'épaisseur de
 * l'autre, et l'un des deux au moins s'y arrête : un mur qui en traverse un autre n'est pas un coin. Rend la part de cette
 * matière que chacun perd : la moitié s'ils s'arrêtent tous les deux (coupe en biais), tout pour le montant d'un té.
 */
function partsDuCoin(a: Corps, b: Corps, commun: readonly { readonly x: number; readonly y: number }[]): readonly [number, number] | null {
  if (!a.direction || !b.direction || Math.abs(a.direction.x * b.direction.x + a.direction.y * b.direction.y) > EQUERRE) return null;
  const bouts: boolean[] = [];
  for (const [c, autre] of [[a, b], [b, a]] as const) {
    const [t0, t1] = etendue(c.direction!, commun), [s0, s1] = etendue(c.direction!, c.faces.flat(2));
    if (t1 - t0 > autre.epaisseur * (1 + EQUERRE) + CONTACT) return null;
    bouts.push(t0 - s0 <= CONTACT || s1 - t1 <= CONTACT);
  }
  return bouts[0] ? (bouts[1] ? [0.5, 0.5] : [1, 0]) : bouts[1] ? [0, 1] : null;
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

/**
 * Surface (m²) qu'un mur a en commun avec un autre : entière chez les deux, sous le même numéro de paire. `retrait` : un
 * coin d'équerre, compté une seule fois ; ce que ce mur-ci en perd.
 */
export interface PaireRecouverte { readonly paire: number; readonly surface: number; readonly retrait?: number }
const arrondi = (x: number): number => Math.round(x * 1e6) / 1e6;
/** Coins comptés une seule fois et partagés : murs concernés, et surface de ces coins. */
export function coinsDesMurs(murs: readonly (readonly PaireRecouverte[] | undefined)[]): { readonly n: number; readonly surface: number } {
  const coins = murs.map((ps) => (ps ?? []).filter((p) => p.retrait !== undefined)).filter((ps) => ps.length);
  return { n: coins.length, surface: arrondi([...new Map(coins.flat().map((p) => [p.paire, p.surface])).values()].reduce((s, x) => s + x, 0)) };
}
/** Ce que des murs ont en commun et comptent deux fois : chaque paire une seule fois, même si ses deux murs sont là ; `hors` : l'un de ses murs n'y est pas. */
export function communDesMurs(murs: readonly (readonly PaireRecouverte[] | undefined)[]): { readonly n: number; readonly surface: number; readonly hors?: true } {
  const paires = new Map<number, { surface: number; murs: number }>();
  let n = 0;
  for (const mur of murs) {
    const ps = (mur ?? []).filter((p) => p.retrait === undefined);
    if (!ps.length) continue;
    n++;
    for (const p of ps) paires.set(p.paire, { surface: p.surface, murs: (paires.get(p.paire)?.murs ?? 0) + 1 });
  }
  const l = [...paires.values()];
  return { n, surface: arrondi(l.reduce((s, p) => s + p.surface, 0)), ...(l.some((p) => p.murs < 2) ? { hors: true as const } : {}) };
}
/**
 * Pour chaque mur mesuré : ce qu'il a en commun avec chacun des autres, ou « trop » quand les autres murs recouvrent plus
 * de `RECOUVREMENT_ADMIS` de sa surface, coins à part, ou qu'ils le recouvrent en entier, coins compris. Un mur non évalué ne compte plus, sa paire non plus.
 */
export function recouvrementsMurs(m: Modele, mesurer: (o: Occurrence, W: Matrice4) => MurMesure | null): (id: Id, W: Matrice4) => readonly PaireRecouverte[] | "trop" {
  const murs = corpsDesMurs(m, mesurer);
  if (!murs) return () => "trop";
  const ordre = murs.map((_, i) => i).sort((a, b) => murs[a]!.min.x - murs[b]!.min.x);
  const part = murs.map(() => 0), coins = murs.map(() => 0), paires: { readonly a: number; readonly b: number; readonly v: number; readonly parts: readonly [number, number] | null }[] = [];
  let pas = 0;
  for (const [rang, a] of ordre.entries()) for (let k = rang + 1; k < ordre.length; k++) {
    const b = ordre[k]!, [p, q] = [murs[a]!, murs[b]!];
    if (++pas > PAS_MAX) return () => "trop";
    if (q.min.x > p.max.x - CONTACT) break;
    if ((["x", "y", "z"] as const).some((c) => Math.min(p.max[c], q.max[c]) - Math.max(p.min[c], q.min[c]) <= CONTACT)) continue;
    const commun: { x: number; y: number }[] = [], v = volumeCommun(p, q, (n) => { pas += n; }, (x, y) => commun.push({ x, y }));
    if (v / Math.min(p.epaisseur, q.epaisseur) <= NEGLIGEABLE) continue;
    const parts = partsDuCoin(p, q, commun), compte = parts ? coins : part;
    paires.push({ a, b, v, parts });
    compte[a]! += v / p.epaisseur;
    compte[b]! += v / q.epaisseur;
  }
  const trop = murs.map((c, i) => part[i]! > RECOUVREMENT_ADMIS * c.nette || part[i]! + coins[i]! >= c.nette - NEGLIGEABLE);
  const communes = murs.map((): PaireRecouverte[] => []);
  for (const [paire, { a, b, v, parts }] of paires.entries()) if (!trop[a] && !trop[b])
    for (const [k, i] of [a, b].entries()) communes[i]!.push({ paire, surface: v / Math.max(murs[a]!.epaisseur, murs[b]!.epaisseur), ...(parts ? { retrait: (parts[k]! * v) / murs[i]!.epaisseur } : {}) });
  const parId = new Map<Id, number[]>();
  for (const [i, c] of murs.entries()) { const l = parId.get(c.id); if (l) l.push(i); else parId.set(c.id, [i]); }
  // Un même objet peut être placé plusieurs fois par des groupes répétés : sa place le distingue.
  const ecart = (i: number, W: Matrice4) => murs[i]!.W.reduce((s, x, k) => s + Math.abs(x - W[k]!), 0);
  return (id, W) => {
    const i = parId.get(id)?.reduce((x, y) => (ecart(y, W) < ecart(x, W) ? y : x));
    return i === undefined ? [] : trop[i] ? "trop" : communes[i]!;
  };
}
