/**
 * Murs depuis un plan scanné (cas 4, lot C1, suite point 5b : D4-F23-036 ; maquette `cas-4/maquettes/c1-suite-5b-scan.png` ;
 * « Ok » de Roch du 29.11.2026 sur le point 20, dont 20e : épaisseur relevée sur le scan, arrondie au cm). Pur : ni React,
 * ni DOM.
 *
 * Sur l'image en niveaux de gris d'un fond calé, la détection cherche les murs tracés dans les axes de l'image :
 * - le seuil entre trait et papier est calculé sur l'image (méthode d'Otsu), jamais donné ;
 * - un « trait » est une bande sombre faite de plages horizontales (ou verticales) plus longues que la longueur minimale
 *   et que l'épaisseur maximale cherchées ; sa ligne médiane est ajustée aux moindres carrés, son écart au trait est
 *   l'écart quadratique moyen de ses centres à cette droite ;
 * - un mur est soit une paire de traits fins parallèles dont l'épaisseur hors tout est dans la plage cherchée, soit un
 *   trait plein (mur poché) de cette épaisseur ;
 * - deux tronçons alignés de même épaisseur (au cm) sont un seul mur : sans baie quand un de leurs traits continue entre
 *   eux (jonction en T), avec une baie quand rien ne traverse l'interruption — fenêtre si des traits fins la traversent
 *   dans le sens du mur (vitrage), porte sinon ;
 * - chaque bout de mur va jusqu'à l'axe du mur perpendiculaire qu'il touche.
 * Rien n'est posé ici : chaque proposition est acceptée une à une (`poserPropositionScan`, un pas chacune).
 */
import type { Id, Modele } from "./geometrie-libre.js";
import { rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { type Fond, type PixelFond, type PositionPlan, versPlan } from "./fonds.js";
import { poserMurs } from "./murs.js";
import { poserBaie } from "./baies.js";

export interface ImageGrise {
  readonly largeur: number;
  readonly hauteur: number;
  /** Luminance 0 (noir) à 255 (blanc), ligne par ligne depuis le haut gauche. */
  readonly gris: Uint8Array;
}

export interface ReglagesScan {
  /** Épaisseur des murs cherchés (m). */
  readonly epaisseurMin: number;
  readonly epaisseurMax: number;
  /** Longueur au moins (m). */
  readonly longueurMin: number;
}

export interface BaieScan {
  readonly genre: "porte" | "fenetre";
  /** Distance du début de l'axe au bord de la baie (m). */
  readonly distance: number;
  readonly largeur: number;
}

export interface PropositionScan {
  readonly id: string;
  /** Bouts de l'axe en pixels de l'image (centres de pixels). */
  readonly a: PixelFond;
  readonly b: PixelFond;
  /** Épaisseur relevée, arrondie au cm (20e). */
  readonly epaisseur: number;
  readonly longueur: number;
  /** Écart au trait (m) : écart quadratique moyen des centres des traits à leur droite. */
  readonly ecart: number;
  readonly baies: readonly BaieScan[];
}

export type ErreurScan = "absent" | "non-cale" | "vertical" | "image" | "reglage" | "contraste" | "aucun";

/** Trait relevé dans l'image : bande sombre presque horizontale (repère tourné pour les verticaux). */
interface Trait {
  readonly n: number;
  /** Centre perpendiculaire = c0 + pente · s (s le long du trait, en px). */
  readonly c0: number;
  readonly pente: number;
  readonly debut: number;
  readonly fin: number;
  /** Épaisseur (px, médiane des colonnes). */
  readonly epaisseur: number;
  /** Écart quadratique moyen (px). */
  readonly ecart: number;
}

interface Troncon {
  readonly h: boolean;
  /** Centre de l'axe (px) au milieu du tronçon. */
  c: number;
  pente: number;
  s0: number;
  s1: number;
  /** Épaisseur hors tout (px). */
  readonly t: number;
  readonly ecart: number;
  readonly traits: number[];
  baies: { s0: number; s1: number; genre: "porte" | "fenetre" }[];
}

/** Seuil d'Otsu sur l'histogramme ; `null` si l'image n'a qu'un ton. */
export function seuilOtsu(gris: Uint8Array): number | null {
  const h = new Float64Array(256);
  for (let i = 0; i < gris.length; i++) h[gris[i]!]!++;
  const n = gris.length;
  let somme = 0;
  for (let i = 0; i < 256; i++) somme += i * h[i]!;
  let sB = 0;
  let wB = 0;
  let meilleur = -1;
  let seuil: number | null = null;
  for (let t = 0; t < 255; t++) {
    wB += h[t]!;
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sB += t * h[t]!;
    const mB = sB / wB;
    const mF = (somme - sB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > meilleur) {
      meilleur = v;
      seuil = t;
    }
  }
  return meilleur > 0 ? seuil : null;
}

/**
 * Traits d'un masque (1 = sombre) de L × H : plages le long de x d'au moins `plageMin` px, réunies d'une ligne à la
 * suivante quand elles se recouvrent.
 */
function traitsDuMasque(masque: Uint8Array, L: number, H: number, plageMin: number, tMin: number): Trait[] {
  // Plages par ligne.
  const plages: { y: number; x0: number; x1: number }[] = [];
  const debutLigne: number[] = [];
  for (let y = 0; y < H; y++) {
    debutLigne.push(plages.length);
    let x = 0;
    const o = y * L;
    while (x < L) {
      if (!masque[o + x]) {
        x++;
        continue;
      }
      const x0 = x;
      while (x < L && masque[o + x]) x++;
      if (x - x0 >= plageMin) plages.push({ y, x0, x1: x - 1 });
    }
  }
  debutLigne.push(plages.length);
  // Union des plages qui se recouvrent d'une ligne à la suivante.
  const parent = plages.map((_, i) => i);
  const racine = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (let y = 1; y < H; y++) {
    let j = debutLigne[y - 1]!;
    for (let i = debutLigne[y]!; i < debutLigne[y + 1]!; i++) {
      const p = plages[i]!;
      while (j < debutLigne[y]! && plages[j]!.x1 < p.x0) j++;
      for (let k = j; k < debutLigne[y]! && plages[k]!.x0 <= p.x1; k++) parent[racine(i)] = racine(k);
    }
  }
  const groupes = new Map<number, number[]>();
  plages.forEach((_, i) => {
    const r = racine(i);
    const g = groupes.get(r);
    if (g) g.push(i);
    else groupes.set(r, [i]);
  });
  const traits: Trait[] = [];
  for (const g of groupes.values()) {
    let xmin = Infinity;
    let xmax = -Infinity;
    for (const i of g) {
      xmin = Math.min(xmin, plages[i]!.x0);
      xmax = Math.max(xmax, plages[i]!.x1);
    }
    const n = xmax - xmin + 1;
    const cnt = new Float64Array(n);
    const sy = new Float64Array(n);
    for (const i of g) {
      const p = plages[i]!;
      for (let x = p.x0; x <= p.x1; x++) {
        cnt[x - xmin]!++;
        sy[x - xmin]! += p.y;
      }
    }
    // Colonnes épaisses (mur poché) et fines (trait, vitrage) : une bande se coupe là où son épaisseur change de genre ;
    // un passage fin plus court que l'épaisseur minimale cherchée entre deux parties épaisses n'en est pas un.
    const genre = (k: number) => (!cnt[k] ? -1 : cnt[k]! >= tMin ? 1 : 0);
    const morceaux: [number, number, number][] = [];
    for (let k = 0; k < n; ) {
      const g = genre(k);
      let j = k;
      while (j + 1 < n && genre(j + 1) === g) j++;
      if (g >= 0) morceaux.push([k, j, g]);
      k = j + 1;
    }
    for (let i = 1; i + 1 < morceaux.length; i++) {
      const [k0, k1, g] = morceaux[i]!;
      const av = morceaux[i - 1]!;
      const ap = morceaux[i + 1]!;
      if (g === 0 && av[2] === 1 && ap[2] === 1 && av[1] + 1 === k0 && k1 + 1 === ap[0] && k1 - k0 + 1 < tMin) {
        morceaux.splice(i - 1, 3, [av[0], ap[1], 1]);
        i--;
      }
    }
    for (const [k0, k1] of morceaux) {
      // Droite des centres aux moindres carrés (une valeur par colonne couverte).
      let S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0;
      const epaisseurs: number[] = [];
      for (let k = k0; k <= k1; k++) {
        if (!cnt[k]) continue;
        const x = xmin + k;
        const c = sy[k]! / cnt[k]!;
        S++;
        Sx += x;
        Sy += c;
        Sxx += x * x;
        Sxy += x * c;
        epaisseurs.push(cnt[k]!);
      }
      const d = S * Sxx - Sx * Sx;
      const pente = d > 1e-9 ? (S * Sxy - Sx * Sy) / d : 0;
      const c0 = (Sy - pente * Sx) / S;
      let e2 = 0;
      for (let k = k0; k <= k1; k++) {
        if (!cnt[k]) continue;
        const r = sy[k]! / cnt[k]! - (c0 + pente * (xmin + k));
        e2 += r * r;
      }
      epaisseurs.sort((a, b) => a - b);
      traits.push({ n: traits.length, c0, pente, debut: xmin + k0, fin: xmin + k1, epaisseur: epaisseurs[Math.floor(epaisseurs.length / 2)]!, ecart: Math.sqrt(e2 / S) });
    }
  }
  return traits;
}

const centre = (t: Trait, s: number) => t.c0 + t.pente * s;

/** Retire de [a, b] les intervalles déjà pris ; rend les morceaux restants. */
function restes(a: number, b: number, pris: readonly [number, number][]): [number, number][] {
  let r: [number, number][] = [[a, b]];
  for (const [p, q] of pris) r = r.flatMap(([x, y]): [number, number][] => (q < x || p > y ? [[x, y]] : [...(p > x ? [[x, p - 1] as [number, number]] : []), ...(q < y ? [[q + 1, y] as [number, number]] : [])]));
  return r;
}

/** Tronçons de murs d'une orientation : traits pochés et paires de traits fins. */
function tronconsDe(traits: readonly Trait[], h: boolean, tMin: number, tMax: number, lMin: number): { troncons: Troncon[]; fins: Trait[] } {
  const troncons: Troncon[] = [];
  const fins = traits.filter((t) => t.epaisseur < tMin);
  for (const t of traits)
    if (t.epaisseur >= tMin && t.epaisseur <= tMax && t.fin - t.debut + 1 >= lMin) {
      const m = (t.debut + t.fin) / 2;
      troncons.push({ h, c: centre(t, m), pente: t.pente, s0: t.debut, s1: t.fin, t: t.epaisseur, ecart: t.ecart, traits: [t.n], baies: [] });
    }
  // Paires de traits fins : les plus proches d'abord.
  const paires: { a: Trait; b: Trait; d: number; s0: number; s1: number }[] = [];
  for (let i = 0; i < fins.length; i++)
    for (let j = i + 1; j < fins.length; j++) {
      const a = fins[i]!;
      const b = fins[j]!;
      const s0 = Math.max(a.debut, b.debut);
      const s1 = Math.min(a.fin, b.fin);
      if (s1 - s0 + 1 < lMin) continue;
      const d0 = Math.abs(centre(a, s0) - centre(b, s0));
      const d1 = Math.abs(centre(a, s1) - centre(b, s1));
      // Parallèles au trait près.
      if (Math.abs(d0 - d1) > Math.max(a.epaisseur, b.epaisseur) + 1) continue;
      const d = (d0 + d1) / 2;
      const hors = d + (a.epaisseur + b.epaisseur) / 2;
      if (hors < tMin || hors > tMax) continue;
      paires.push({ a, b, d, s0, s1 });
    }
  paires.sort((x, y) => x.d - y.d);
  const pris = new Map<number, [number, number][]>();
  const prendre = (n: number) => pris.get(n) ?? (pris.set(n, []), pris.get(n)!);
  for (const p of paires) {
    const libresA = restes(p.s0, p.s1, prendre(p.a.n));
    for (const [x, y] of libresA)
      for (const [u, v] of restes(x, y, prendre(p.b.n))) {
        if (v - u + 1 < lMin) continue;
        // Aucun autre trait fin entre les deux sur ce morceau.
        const m = (u + v) / 2;
        const ca = centre(p.a, m);
        const cb = centre(p.b, m);
        const entre = fins.some((f) => f !== p.a && f !== p.b && f.debut <= m && f.fin >= m && (centre(f, m) - ca) * (centre(f, m) - cb) < 0);
        if (entre) continue;
        prendre(p.a.n).push([u, v]);
        prendre(p.b.n).push([u, v]);
        troncons.push({ h, c: (ca + cb) / 2, pente: (p.a.pente + p.b.pente) / 2, s0: u, s1: v, t: p.d + (p.a.epaisseur + p.b.epaisseur) / 2, ecart: Math.max(p.a.ecart, p.b.ecart), traits: [p.a.n, p.b.n], baies: [] });
      }
  }
  return { troncons, fins };
}

/** Centre de l'axe d'un tronçon à l'abscisse s. */
const axe = (w: Troncon, s: number) => w.c + w.pente * (s - (w.s0 + w.s1) / 2);

/**
 * Détecte les murs d'une image (repère pixel) : propositions triées, les plus épaisses et les plus longues d'abord.
 * `echelle` = mètres par pixel du fond.
 */
export function detecterMursScan(img: ImageGrise, echelle: number, r: ReglagesScan): { readonly ok: true; readonly propositions: readonly PropositionScan[]; readonly seuil: number } | { readonly ok: false; readonly erreur: ErreurScan } {
  const fini = (x: number) => Number.isFinite(x) && x > 0;
  if (!(fini(r.epaisseurMin) && fini(r.epaisseurMax) && fini(r.longueurMin) && r.epaisseurMax >= r.epaisseurMin && fini(echelle))) return { ok: false, erreur: "reglage" };
  const L = img.largeur;
  const H = img.hauteur;
  if (!(L > 0 && H > 0 && img.gris.length === L * H)) return { ok: false, erreur: "image" };
  const seuil = seuilOtsu(img.gris);
  if (seuil === null) return { ok: false, erreur: "contraste" };
  const tMin = r.epaisseurMin / echelle;
  const tMax = r.epaisseurMax / echelle;
  const lMin = r.longueurMin / echelle;
  // Une plage plus courte que l'épaisseur maximale peut être la coupe d'un mur de l'autre sens : écartée.
  const plageMin = Math.max(Math.ceil(lMin), Math.floor(tMax) + 2);
  const masque = new Uint8Array(L * H);
  for (let i = 0; i < masque.length; i++) masque[i] = img.gris[i]! <= seuil ? 1 : 0;
  const transpose = new Uint8Array(L * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) transpose[x * H + y] = masque[y * L + x]!;
  const th = traitsDuMasque(masque, L, H, plageMin, tMin);
  const tv = traitsDuMasque(transpose, H, L, plageMin, tMin);
  const H1 = tronconsDe(th, true, tMin, tMax, lMin);
  const V1 = tronconsDe(tv, false, tMin, tMax, lMin);
  const traitsDe = (h: boolean) => (h ? th : tv);
  const toutes = [...H1.troncons, ...V1.troncons];

  // Un tronçon perpendiculaire traverse-t-il [s0, s1] de w ?
  const traverse = (w: Troncon, s0: number, s1: number) =>
    toutes.some((p) => {
      if (p.h === w.h) return false;
      const cp = p.c; // abscisse de p dans le repère de w
      const cw = axe(w, cp);
      return cp + p.t / 2 > s0 && cp - p.t / 2 < s1 && p.s0 - w.t / 2 <= cw && p.s1 + w.t / 2 >= cw;
    });

  // Réunion des tronçons alignés.
  const reunir = (liste: Troncon[], h: boolean, fins: readonly Trait[]): Troncon[] => {
    const tr = [...liste].sort((a, b) => a.s0 - b.s0);
    const sortie: Troncon[] = [];
    const fait = new Set<Troncon>();
    for (const w of tr) {
      if (fait.has(w)) continue;
      fait.add(w);
      let cur = w;
      for (;;) {
        const suivant = tr.find((x) => !fait.has(x) && x.s0 >= cur.s0 && Math.abs(axe(cur, (x.s0 + x.s1) / 2) - axe(x, (x.s0 + x.s1) / 2)) <= Math.max(cur.t, x.t) / 2 && Math.abs(cur.t - x.t) * echelle <= 0.01 + echelle);
        if (!suivant) break;
        const g0 = cur.s1 + 1;
        const g1 = suivant.s0 - 1;
        let baie: Troncon["baies"][number] | null = null;
        if (g1 >= g0) {
          const continu = cur.traits.some((n) => suivant.traits.includes(n) || (traitsDe(h)[n]!.debut <= g0 && traitsDe(h)[n]!.fin >= g1)) || suivant.traits.some((n) => traitsDe(h)[n]!.debut <= g0 && traitsDe(h)[n]!.fin >= g1);
          if (!continu) {
            if (traverse(cur, g0, g1)) break;
            const m = (g0 + g1) / 2;
            const c = axe(cur, m);
            const vitrage = fins.filter((f) => f.debut <= g1 && f.fin >= g0 && Math.abs(centre(f, m) - c) <= cur.t / 2);
            const couvert = vitrage.reduce((a, f) => Math.max(a, Math.min(f.fin, g1) - Math.max(f.debut, g0) + 1), 0);
            baie = { s0: g0, s1: g1, genre: couvert >= (g1 - g0 + 1) / 2 ? "fenetre" : "porte" };
          }
        }
        fait.add(suivant);
        const s1 = Math.max(cur.s1, suivant.s1);
        const lc = cur.s1 - cur.s0 + 1;
        const ls = suivant.s1 - suivant.s0 + 1;
        const m = (cur.s0 + s1) / 2;
        cur = {
          h,
          c: (axe(cur, m) * lc + axe(suivant, m) * ls) / (lc + ls),
          pente: (cur.pente * lc + suivant.pente * ls) / (lc + ls),
          s0: cur.s0,
          s1,
          t: (cur.t * lc + suivant.t * ls) / (lc + ls),
          ecart: Math.max(cur.ecart, suivant.ecart),
          traits: [...new Set([...cur.traits, ...suivant.traits])],
          baies: [...cur.baies, ...(baie ? [baie] : []), ...suivant.baies],
        };
      }
      sortie.push(cur);
    }
    return sortie;
  };
  const murs = [...reunir(H1.troncons, true, H1.fins), ...reunir(V1.troncons, false, V1.fins)];

  // Bouts jusqu'à l'axe du mur perpendiculaire touché.
  const bouts = murs.map((w) => {
    let s0 = w.s0;
    let s1 = w.s1 + 1;
    for (const p of murs) {
      if (p.h === w.h) continue;
      const cw = axe(w, p.c);
      if (!(p.s0 - w.t / 2 - 1 <= cw && p.s1 + w.t / 2 + 1 >= cw)) continue;
      // Centre continu du pixel : indice + 0,5.
      const cp = axe(p, cw) + 0.5;
      if (Math.abs(cp - w.s0) <= p.t / 2 + w.t / 2 + 1) s0 = cp;
      if (Math.abs(cp - (w.s1 + 1)) <= p.t / 2 + w.t / 2 + 1) s1 = cp;
    }
    return { w, s0, s1 };
  });

  const propositions: PropositionScan[] = [];
  for (const { w, s0, s1 } of bouts) {
    if ((s1 - s0) < lMin) continue;
    // Centres de pixels : + 0,5 dans les deux sens.
    const pt = (s: number): PixelFond => (w.h ? { u: s, v: axe(w, s) + 0.5 } : { u: axe(w, s) + 0.5, v: s });
    const longueur = Math.hypot(s1 - s0, axe(w, s1) - axe(w, s0)) * echelle;
    propositions.push({
      id: "",
      a: pt(s0),
      b: pt(s1),
      epaisseur: Math.round(w.t * echelle * 100) / 100,
      longueur,
      ecart: w.ecart * echelle,
      baies: w.baies.map((b) => ({ genre: b.genre, distance: (b.s0 - s0) * echelle, largeur: (b.s1 - b.s0 + 1) * echelle })),
    });
  }
  propositions.sort((a, b) => b.epaisseur - a.epaisseur || b.longueur - a.longueur || a.a.v - b.a.v || a.a.u - b.a.u);
  const numerotees = propositions.map((p, i) => ({ ...p, id: `m${i + 1}` }));
  return numerotees.length ? { ok: true, propositions: numerotees, seuil } : { ok: false, erreur: "aucun" };
}

/** Fond utilisable pour la détection : présent, à plat, calé. */
export function fondPourScan(m: Modele, id: Id): Fond | { readonly erreur: ErreurScan } {
  const f = m.annotations?.fonds?.[id];
  if (!f) return { erreur: "absent" };
  if (f.vertical) return { erreur: "vertical" };
  if (!f.cale) return { erreur: "non-cale" };
  return f;
}

/** Axe d'une proposition dans le plan du dessin (m). */
export function axePropositionScan(f: Fond, p: PropositionScan): readonly [PositionPlan, PositionPlan] {
  return [versPlan(f.pose, p.a), versPlan(f.pose, p.b)];
}

export interface ParametresAcceptationScan {
  /** Hauteur des murs (barre Mur). */
  readonly hauteur: number;
  /** Hauteur et allège des fenêtres (barre Baie) ; une porte part du sol et monte au même linteau (allège + hauteur). */
  readonly baie: { readonly hauteur: number; readonly allege: number; readonly vantaux: 1 | 2 };
  /** Niveau auquel rattacher le mur ; null = aucun. */
  readonly niveau: Id | null;
}

export type ErreurAcceptationScan = ErreurScan | "mur" | "baie";

/** Pose une proposition acceptée : un mur dans l'axe relevé, à l'altitude du fond, et ses baies (un pas à l'appelant). */
export function poserPropositionScan(m: Modele, fondId: Id, p: PropositionScan, q: ParametresAcceptationScan): { readonly ok: true; readonly modele: Modele; readonly mur: Id; readonly baies: readonly Id[] } | { readonly ok: false; readonly erreur: ErreurAcceptationScan; readonly detail?: string } {
  const f = fondPourScan(m, fondId);
  if ("erreur" in f) return { ok: false, erreur: f.erreur };
  const [a, b] = axePropositionScan(f, p);
  const z = f.altitude;
  const w = poserMurs(m, [[{ x: a.x, y: a.y, z }, { x: b.x, y: b.y, z }]], { epaisseur: p.epaisseur, hauteur: q.hauteur, reference: "axe" });
  if (!w.ok) return { ok: false, erreur: "mur", detail: w.erreur };
  let modele = w.modele;
  const mur = w.ids[0]!;
  const baies: Id[] = [];
  for (const x of p.baies) {
    const linteau = q.baie.allege + q.baie.hauteur;
    const r = poserBaie(modele, mur, { genre: x.genre, distance: x.distance, largeur: x.largeur, hauteur: x.genre === "porte" ? linteau : q.baie.hauteur, allege: x.genre === "porte" ? 0 : q.baie.allege, vantaux: x.genre === "porte" ? 1 : q.baie.vantaux, main: "gauche", cote: "gauche" });
    if (!r.ok) return { ok: false, erreur: "baie", detail: r.erreur };
    modele = r.modele;
    baies.push(r.id);
  }
  if (q.niveau) modele = rattacherOccurrencesNiveau(modele, [modele.annotations!.murs![mur]!.occurrence], q.niveau).modele;
  return { ok: true, modele, mur, baies };
}
