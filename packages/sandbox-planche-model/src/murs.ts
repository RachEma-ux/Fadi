import { sansRapport } from "./noyau-interne.js";
import { signerGroupeMur } from "./provenance-mur.js";
/**
 * Murs à épaisseur de la Planche (cas 4 du catalogue des extensions, étape 4 : D4-F5-003). Pur : ni React, ni DOM.
 *
 * Un mur (`annotations.murs`, préfixe « w ») est un tracé d'axe (polyligne horizontale, ouverte ou fermée), une épaisseur,
 * une hauteur et un côté de référence : l'axe, le nu intérieur (le tracé est la face gauche du mur, dans le sens du
 * tracé) ou le nu extérieur (face droite). Sa géométrie est un groupe ordinaire de la racine (`occurrence`), extrudé
 * depuis son empreinte : il reste modifiable directement (pousser-tirer…).
 *
 * Jonctions, calculées à chaque pose :
 * - angle en L dans un tracé continu, ou entre deux murs qui se rejoignent par leurs extrémités : coupe d'onglet ;
 * - jonction en T (extrémité posée sur l'axe d'un autre mur) : le mur s'arrête contre la face du mur traversant ;
 * - croisement de deux axes, angle trop aigu, mur voisin modifié à la main : **signalés**, jamais corrigés en silence.
 * Un mur modifié à la main (sa géométrie n'est plus celle qui a été posée) n'est jamais régénéré.
 */
import { reporterClassementOccurrence } from "./metre-classe.js";
import type { BaieMur, CoucheMur, Mur } from "./annotations.js";
import { type Definition, type Id, type Matrice4, type Modele, type Occurrence, IDENTITE, ajouterSegment, ajouterSegments, appliquer, contexte, creerGroupeDepuisFaces, deplacerVersContexte, effacerEntites, estSolide, grouperVide, modifierAnnotations, modifierAretes, nombreInstances, nombreOccurrences, peindreOccurrences, pousserTirer, rattacherOccurrencesNiveau, remplacerContenuDefinition, volume } from "./geometrie-libre.js";
import { estProfilMurSousToiture, facesMurSousToiture, type SousFacePourMurs } from "./murs-sous-toiture.js";
import { altitudeFinie } from "./niveaux.js";
import { type Vec3, dist } from "./vecteur.js";

export type ReferenceMur = Mur["reference"];
export const REFERENCES_MUR: readonly ReferenceMur[] = ["axe", "interieur", "exterieur"];
/** Tolérance de coïncidence des points d'axe (m) et d'angle (cosinus de l'angle le plus aigu admis entre deux segments). */
const EPS = 1e-6;
const COS_AIGU = Math.cos((10 * Math.PI) / 180);

export type JonctionMur = "angle" | "te" | "croix" | "noeud" | "couches" | "aigu" | "voisin-modifie" | "voisin-verrouille";
export type ErreurMur = "axe" | "epaisseur" | "hauteur" | "couches" | "aigu" | "absent";

export interface ParametresMur {
  readonly epaisseur: number;
  readonly hauteur: number;
  readonly reference: ReferenceMur;
  /** (D4-F5-027) Couches saisies, de gauche à droite ; leur somme doit être l'épaisseur. */
  readonly couches?: readonly CoucheMur[];
  /** (Cas 4, suite C1, point 2) Type de mur dont viennent les couches (`types-murs.ts`). */
  readonly type?: Id;
}

/** Nombre maximal de couches d'un mur (choix Fadi : borne la saisie et la géométrie). */
export const COUCHES_MUR_MAX = 12;

/** Couches valides : 1 à 12, épaisseurs positives, noms d'au plus 60 caractères, somme égale à l'épaisseur. */
export function couchesValides(couches: readonly CoucheMur[] | undefined, epaisseur: number): boolean {
  if (couches === undefined) return true;
  if (couches.length < 1 || couches.length > COUCHES_MUR_MAX) return false;
  if (!couches.every((c) => Number.isFinite(c.epaisseur) && c.epaisseur > 0 && (c.nom === null || (typeof c.nom === "string" && c.nom.length > 0 && c.nom.length <= 60)) && (c.materiau === undefined || (typeof c.materiau === "string" && c.materiau.length > 0 && c.materiau.length <= 40)))) return false;
  return Math.abs(couches.reduce((t, c) => t + c.epaisseur, 0) - epaisseur) <= 1e-6;
}

/** Refus commun : le mur est verrouillé, par lui-même ou par sa balise ; `mur` est celui qu'il faut nommer. */
export interface RefusMurVerrouille {
  readonly ok: false;
  readonly erreur: "mur-verrouille";
  readonly mur: Id;
}

/** Ce qui verrouille un mur : lui-même (`objet`), sa balise (son nom), ou les deux ; une de ses couches compte comme lui. */
export function verrouMur(m: Modele, w: Pick<Mur, "occurrence">): { readonly objet: boolean; readonly balise: string | null } | null {
  const o = m.racine.occurrences[w.occurrence];
  if (!o) return null;
  const couches = Object.values(m.definitions[o.definition]?.contenu.occurrences ?? {});
  const objet = !!o.verrouille || couches.some((c) => c.verrouille);
  const balise = [o, ...couches].map((x) => (x.balise ? m.annotations?.balises?.[x.balise] : undefined)).find((b) => b?.verrouillee)?.nom ?? null;
  return objet || balise !== null ? { objet, balise } : null;
}

export const refusMurVerrouille = (mur: Id): RefusMurVerrouille => ({ ok: false, erreur: "mur-verrouille", mur });

/** Phrase affichée pour un mur verrouillé resté tel quel : lequel, et pourquoi ; `null` s'il n'est pas verrouillé. */
export function texteMurVerrouille(m: Modele, id: Id): string | null {
  const w = m.annotations?.murs?.[id];
  const v = w ? verrouMur(m, w) : null;
  if (!w || !v) return null;
  const nom = m.racine.occurrences[w.occurrence]?.nom || id;
  if (v.objet && v.balise !== null) return `Le mur « ${nom} » reste tel quel : il est verrouillé, et sa balise « ${v.balise} » aussi. Déverrouillez les deux (Info entité et panneau Balises) pour le modifier.`;
  return v.balise === null
    ? `Le mur « ${nom} » reste tel quel : il est verrouillé. Déverrouillez-le (Info entité ou menu contextuel) pour le modifier.`
    : `Le mur « ${nom} » reste tel quel : sa balise « ${v.balise} » est verrouillée. Déverrouillez-la (panneau Balises) pour le modifier.`;
}

type P2 = { readonly x: number; readonly y: number };
const sous = (a: P2, b: P2): P2 => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: P2, b: P2): P2 => ({ x: a.x + b.x, y: a.y + b.y });
const fois = (a: P2, k: number): P2 => ({ x: a.x * k, y: a.y * k });
const croix = (a: P2, b: P2): number => a.x * b.y - a.y * b.x;
const scal = (a: P2, b: P2): number => a.x * b.x + a.y * b.y;
const norme = (a: P2): number => Math.hypot(a.x, a.y);
const unit = (a: P2): P2 => fois(a, 1 / norme(a));
const gauche = (d: P2): P2 => ({ x: -d.y, y: d.x });
const memePoint = (a: P2, b: P2): boolean => norme(sous(a, b)) <= 1e-4;
/** Deux murs ne se joignent qu'à la même altitude d'axe (deux étages superposés ne se touchent pas). */
const memeAltitude = (a: Pick<Mur, "axe">, b: Pick<Mur, "axe">): boolean => Math.abs((a.axe[0]?.z ?? 0) - (b.axe[0]?.z ?? 0)) <= 1e-4;

/** Décalages gauche / droite de l'axe selon la référence (gauche positif). */
export function decalages(p: ParametresMur): { readonly g: number; readonly d: number } {
  if (p.reference === "interieur") return { g: 0, d: -p.epaisseur };
  if (p.reference === "exterieur") return { g: p.epaisseur, d: 0 };
  return { g: p.epaisseur / 2, d: -p.epaisseur / 2 };
}

/** Intersection des droites (a + t·u) et (b + s·v) ; `null` si parallèles. */
function intersection(a: P2, u: P2, b: P2, v: P2): P2 | null {
  const k = croix(u, v);
  if (Math.abs(k) < 1e-12) return null;
  return plus(a, fois(u, croix(sous(b, a), v) / k));
}

/** Projection paramétrique d'un point sur un segment : t ∈ ]0, 1[ et distance, ou `null` hors segment. */
function surSegment(p: P2, a: P2, b: P2): number | null {
  const ab = sous(b, a);
  const L2 = scal(ab, ab);
  if (L2 < EPS) return null;
  const t = scal(sous(p, a), ab) / L2;
  if (t <= 1e-6 || t >= 1 - 1e-6) return null;
  return norme(sous(p, plus(a, fois(ab, t)))) <= 1e-4 ? t : null;
}

const segmentsDe = (m: { readonly axe: readonly P2[]; readonly ferme: boolean }): [P2, P2][] => {
  const s: [P2, P2][] = [];
  for (let i = 0; i + 1 < m.axe.length; i++) s.push([m.axe[i]!, m.axe[i + 1]!]);
  if (m.ferme && m.axe.length > 2) s.push([m.axe[m.axe.length - 1]!, m.axe[0]!]);
  return s;
};

/** Mur tel que l'empreinte le lit (posé ou en cours de pose : un mur en cours n'a pas encore d'identifiant). */
export type MurLu = Pick<Mur, "axe" | "ferme" | "epaisseur" | "hauteur" | "reference"> & { readonly id?: Id; readonly couches?: readonly CoucheMur[] };

/** Lieu d'une jonction notée (plan, à l'altitude de l'axe). */
export interface LieuJonction {
  readonly jonction: JonctionMur;
  readonly x: number;
  readonly y: number;
}

export interface EmpreinteMur {
  /**
   * Contour du mur entier : boucles de chaque morceau (un mur coupé par un mur plus ancien qu'il croise est en plusieurs
   * morceaux) ; mur fermé d'un seul tenant : contour extérieur et contour intérieur (`anneau`).
   */
  readonly boucles: readonly (readonly Vec3[])[];
  readonly anneau: boolean;
  /** (D4-F5-027) Boucles de chaque couche, de gauche à droite (absentes sans couche). */
  readonly couches: readonly (readonly (readonly Vec3[])[])[];
  readonly jonctions: readonly JonctionMur[];
  readonly lieux: readonly LieuJonction[];
  readonly erreur: "aigu" | null;
}

/** Bords des couches (décalages signés, de gauche à droite) : `[g, d]` sans couche, n + 1 bords pour n couches. */
export function bordsDesCouches(w: Pick<MurLu, "epaisseur" | "reference" | "couches">): number[] {
  const { g, d } = decalages({ epaisseur: w.epaisseur, hauteur: 1, reference: w.reference });
  if (!w.couches?.length) return [g, d];
  const bords = [g];
  let o = g;
  for (const c of w.couches) bords.push((o -= c.epaisseur));
  bords[bords.length - 1] = d;
  return bords;
}

/** Ordre de pose : un mur sans identifiant (en cours) est le plus récent ; sinon ordre des identifiants (w1 < w2 < w10). */
// Même ordre que `localeCompare(b, "fr", { numeric: true })`, sans recréer le comparateur à chaque appel.
const ORDRE_IDS = new Intl.Collator("fr", { numeric: true });
const plusAncien = (a: MurLu, b: MurLu): boolean => a.id !== undefined && (b.id === undefined || ORDRE_IDS.compare(a.id, b.id) < 0);

// Boîte de l'axe d'un mur (plan).
function boiteAxe(w: MurLu): { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of w.axe) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
}
/**
 * Un voisin ne compte dans l'empreinte que par contact d'axes : extrémités confondues (1e-4), extrémité sur son axe
 * (1e-4) ou axes qui se croisent. Des boîtes d'axes écartées de plus de 1e-3 excluent tout contact : le voisin est
 * écarté d'avance, sans rien changer au résultat (l'ordre des voisins restants est gardé).
 */
const MARGE_CONTACT = 1e-3;
function contactPossible(a: MurLu, b: MurLu): boolean {
  const p = boiteAxe(a), q = boiteAxe(b);
  return !(p.x1 + MARGE_CONTACT < q.x0 || q.x1 + MARGE_CONTACT < p.x0 || p.y1 + MARGE_CONTACT < q.y0 || q.y1 + MARGE_CONTACT < p.y0);
}

/** Axe coupé aux points où il croise l'axe d'un mur plus ancien (raccord en croix) ; `null` s'il n'en croise aucun. */
function morceaux(mur: MurLu, voisins: readonly MurLu[]): P2[][] | null {
  const segs = segmentsDe(mur);
  const coupes: { i: number; t: number; p: P2 }[] = [];
  for (const [i, [a, b]] of segs.entries()) {
    for (const w of voisins) {
      if (!plusAncien(w, mur)) continue;
      for (const [c, e] of segmentsDe(w)) {
        const k = croix(sous(b, a), sous(e, c));
        if (Math.abs(k) < 1e-12) continue;
        const t = croix(sous(c, a), sous(e, c)) / k;
        const s = croix(sous(c, a), sous(b, a)) / k;
        if (t > 1e-6 && t < 1 - 1e-6 && s > 1e-6 && s < 1 - 1e-6) coupes.push({ i, t, p: plus(a, fois(sous(b, a), t)) });
      }
    }
  }
  if (!coupes.length) return null;
  coupes.sort((x, y) => x.i - y.i || x.t - y.t);
  // Deux murs plus anciens qui se croisent au même point de cet axe : une seule coupe (sinon un morceau de longueur nulle).
  for (let k = coupes.length - 1; k > 0; k--) {
    const a = coupes[k - 1]!, b = coupes[k]!;
    if (Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) < 1e-6) coupes.splice(k, 1);
  }
  const pts = mur.axe as readonly P2[];
  if (!mur.ferme) {
    const res: P2[][] = [];
    let courant: P2[] = [pts[0]!];
    let c = 0;
    for (let i = 0; i < segs.length; i++) {
      while (c < coupes.length && coupes[c]!.i === i) {
        courant.push(coupes[c]!.p);
        res.push(courant);
        courant = [coupes[c]!.p];
        c++;
      }
      courant.push(pts[i + 1]!);
    }
    res.push(courant);
    return nonNuls(res);
  }
  // Mur fermé : on part de la première coupe et on fait le tour.
  const n = segs.length;
  const res: P2[][] = [];
  const premiere = coupes[0]!;
  let courant: P2[] = [premiere.p];
  let c = 1;
  for (let k = 0; k <= n; k++) {
    const i = (premiere.i + k) % n;
    while (c < coupes.length && coupes[c]!.i === i && (k > 0 || coupes[c]!.t > premiere.t)) {
      courant.push(coupes[c]!.p);
      res.push(courant);
      courant = [coupes[c]!.p];
      c++;
    }
    if (k === n) break;
    courant.push(pts[(i + 1) % n]!);
  }
  courant.push(premiere.p);
  res.push(courant);
  return nonNuls(res);
}

/** Écarte les morceaux de longueur nulle (jamais extrudés). */
const nonNuls = (ms: P2[][]): P2[][] => ms.filter((m) => m.slice(1).reduce((l, p, i) => l + Math.hypot(p.x - m[i]!.x, p.y - m[i]!.y), 0) > 1e-6);

/**
 * Empreinte d'un mur (pur) d'après son axe, ses paramètres et les murs voisins : onglets aux angles du tracé et aux
 * extrémités jointes à l'extrémité d'un autre mur (couche avec couche quand les deux murs ont le même nombre de couches),
 * arrêt contre la face d'un mur traversé (T), nœud de trois murs ou plus réglé par la paire alignée, croix réglée par le
 * mur le plus récent (coupé contre l'autre). Jonctions impossibles (nœud sans paire alignée, couches incompatibles,
 * angle aigu) **signalées** avec leur lieu, jamais corrigées en silence.
 */
export function empreinteMur(mur: MurLu, tous: readonly MurLu[] = []): EmpreinteMur {
  const voisins = tous.filter((w) => memeAltitude(w, mur) && (mur.id === undefined || w.id !== mur.id) && contactPossible(w, mur));
  const z = mur.axe[0]?.z ?? 0;
  const bords = bordsDesCouches(mur);
  const nb = bords.length - 1;
  // Jonctions notées une fois par lieu (chaque bord du mur repasse par les mêmes sommets).
  const notees = new Map<string, LieuJonction>();
  const noter = (j: JonctionMur, p: P2) => notees.set(`${j}@${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)}`, { jonction: j, x: p.x, y: p.y });
  let erreur: "aigu" | null = null;
  const z3 = (p: P2): Vec3 => ({ x: p.x, y: p.y, z });
  const coupe = morceaux(mur, voisins);
  const pieces: { axe: readonly P2[]; ferme: boolean }[] = coupe ? coupe.map((axe) => ({ axe, ferme: false })) : [{ axe: mur.axe, ferme: mur.ferme }];
  if (coupe) for (const p of coupe.slice(0, mur.ferme ? coupe.length : coupe.length - 1)) noter("croix", p[p.length - 1]!);

  const boucles: Vec3[][] = [];
  const parCouche: Vec3[][][] = Array.from({ length: mur.couches?.length ? nb : 0 }, () => []);
  for (const piece of pieces) {
    const segs = segmentsDe(piece);
    const dir = segs.map(([a, b]) => unit(sous(b, a)));
    /** Point du bord `offV` à la jonction entre une direction u (bord `offU`) et v, au sommet s. */
    const onglet = (s: P2, u: P2, v: P2, offU: number, offV: number): P2 => {
      if (scal(u, v) < -COS_AIGU) {
        erreur = "aigu";
        noter("aigu", s);
      } else if (Math.abs(croix(u, v)) > 1e-9) noter("angle", s);
      return intersection(plus(s, fois(gauche(u), offU)), u, plus(s, fois(gauche(v), offV)), v) ?? plus(s, fois(gauche(v), offV));
    };
    /** Extrémités ouvertes des voisins posées au point s, avec la direction qui en part. */
    const auPoint = (s: P2) => {
      const r: { w: MurLu; debutW: boolean; away: P2; bordsW: number[] }[] = [];
      for (const w of voisins) {
        if (w.ferme) continue;
        const ws = segmentsDe(w);
        const [a0, b0] = ws[0]!;
        const [aN, bN] = ws[ws.length - 1]!;
        if (memePoint(s, a0)) r.push({ w, debutW: true, away: unit(sous(b0, a0)), bordsW: bordsDesCouches(w) });
        else if (memePoint(s, bN)) r.push({ w, debutW: false, away: unit(sous(aN, bN)), bordsW: bordsDesCouches(w) });
      }
      return r;
    };
    /** Extrémité d'un morceau ouvert, au bord i : L, nœud, T, sinon bout droit. */
    const bout = (s: P2, v: P2, i: number, quel: "debut" | "fin"): P2 => {
      const off = bords[i]!;
      const sortant = quel === "debut" ? v : fois(v, -1);
      const droit = plus(s, fois(gauche(v), off));
      const joints = auPoint(s);
      // Arrêt contre la face d'un hôte (direction e, bords gauche / droite de l'hôte dans ce sens).
      const contre = (e: P2, hg: number, hd: number): P2 | null => {
        const faces = [plus(s, fois(gauche(e), hg)), plus(s, fois(gauche(e), hd))];
        const face = faces.reduce((x, y) => (scal(sous(y, s), sortant) > scal(sous(x, s), sortant) ? y : x));
        return intersection(plus(s, fois(gauche(v), off)), v, face, e);
      };
      if (joints.length >= 2) {
        // Nœud de trois murs ou plus : la paire alignée se prolonge, les autres s'arrêtent sur sa face ; sans paire, signalé.
        const tous3 = [{ moi: true, away: sortant, bordsW: bords }, ...joints.map((j) => ({ moi: false, away: j.away, bordsW: j.bordsW }))];
        let paire: [number, number] | null = null;
        for (let a = 0; a < tous3.length && !paire; a++) for (let b = a + 1; b < tous3.length; b++) if (scal(tous3[a]!.away, tous3[b]!.away) < -0.9999) { paire = [a, b]; break; }
        if (!paire) {
          noter("noeud", s);
          return droit;
        }
        if (paire[0] === 0) return droit;
        const h = tous3[paire[0]]!;
        // Hôte orienté par sa direction partant du nœud : bords (décalages à gauche de cette direction).
        const hb = joints[paire[0] - 1]!;
        const hg = hb.debutW ? hb.bordsW[0]! : -hb.bordsW[hb.bordsW.length - 1]!;
        const hd = hb.debutW ? hb.bordsW[hb.bordsW.length - 1]! : -hb.bordsW[0]!;
        const r = contre(h.away, hg, hd);
        if (r) {
          noter("te", s);
          return r;
        }
        return droit;
      }
      if (joints.length === 1) {
        // L entre deux murs : bord i ↔ bord correspondant du voisin (même sens de parcours : même indice ; sinon miroir).
        const { debutW, away, bordsW } = joints[0]!;
        const memeSens = (quel === "debut" && !debutW) || (quel === "fin" && debutW);
        const nw = bordsW.length - 1;
        const correspondant = (j: number): number => (memeSens ? bordsW[j]! : -bordsW[nw - j]!);
        const point = (j: number, bordW: number): P2 => (quel === "debut" ? onglet(s, fois(away, -1), v, bordW, bords[j]!) : onglet(s, v, away, bords[j]!, bordW));
        if (nw === nb) return point(i, correspondant(i));
        // Couches incompatibles : le mur entier est raccordé d'onglet ; les bords intérieurs s'arrêtent sur la ligne d'onglet.
        noter("couches", s);
        if (i === 0) return point(0, correspondant(0));
        if (i === nb) return point(nb, correspondant(nw));
        const pg = point(0, correspondant(0));
        const pd = point(nb, correspondant(nw));
        return intersection(plus(s, fois(gauche(v), off)), v, pg, sous(pd, pg)) ?? droit;
      }
      // T : l'extrémité est sur l'axe d'un voisin, hors de ses extrémités (le mur entier, toutes couches, s'arrête sur sa face).
      for (const w of voisins) {
        const wo = decalages(w);
        for (const [a, b] of segmentsDe(w)) {
          if (surSegment(s, a, b) === null) continue;
          const r = contre(unit(sous(b, a)), wo.g, wo.d);
          if (r) {
            noter("te", s);
            return r;
          }
        }
      }
      return droit;
    };
    const cotes = (i: number): P2[] => {
      const off = bords[i]!;
      const pts: P2[] = [];
      const n = segs.length;
      for (let k = 0; k < n; k++) {
        const [a] = segs[k]!;
        if (k === 0 && !piece.ferme) pts.push(bout(a, dir[0]!, i, "debut"));
        else pts.push(onglet(a, dir[(k - 1 + n) % n]!, dir[k]!, off, off));
      }
      if (!piece.ferme) pts.push(bout(segs[n - 1]![1], dir[n - 1]!, i, "fin"));
      return pts;
    };
    const bande = (i: number, j: number): Vec3[][] => {
      const gch = cotes(i);
      const drt = cotes(j);
      return piece.ferme ? [gch.map(z3), drt.map(z3)] : [[...gch, ...drt.reverse()].map(z3)];
    };
    boucles.push(...bande(0, nb));
    for (let k = 0; k < parCouche.length; k++) parCouche[k]!.push(...bande(k, k + 1));
  }
  // Croisement avec un mur plus récent : réglé par lui (il est coupé contre ce mur), noté ici comme une croix.
  for (const [a, b] of segmentsDe(mur)) {
    for (const w of voisins) {
      if (plusAncien(w, mur)) continue;
      for (const [c, e] of segmentsDe(w)) {
        const k = croix(sous(b, a), sous(e, c));
        if (Math.abs(k) < 1e-12) continue;
        const t = croix(sous(c, a), sous(e, c)) / k;
        const s = croix(sous(c, a), sous(b, a)) / k;
        if (t > 1e-6 && t < 1 - 1e-6 && s > 1e-6 && s < 1 - 1e-6) noter("croix", plus(a, fois(sous(b, a), t)));
      }
    }
  }
  // Les morceaux d'une croix s'arrêtent sur les faces du mur croisé comme un T : la jonction reste une croix.
  const croixVues = [...notees.values()].filter((l) => l.jonction === "croix");
  const lieux = [...notees.values()].filter((l) => l.jonction !== "te" || !croixVues.some((c) => memePoint(c, l)));
  return { boucles, anneau: !coupe && mur.ferme, couches: parCouche, jonctions: lieux.map((l) => l.jonction), lieux, erreur };
}

/**
 * Signature d'un groupe de mur : sommets (au dixième de millimètre), transformation de l'occurrence, matières des faces et
 * verrou. Elle détecte une modification à la main (géométrie éditée, objet déplacé / tourné / mis à l'échelle, face peinte,
 * objet verrouillé) ; un tel mur n'est jamais régénéré. Nom, balise, matière de l'objet et données d'extension n'y entrent
 * pas : la régénération les garde.
 */
export function signatureGroupe(m: Modele, occurrence: Id): string | null {
  const o = m.racine.occurrences[occurrence];
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def) return null;
  return signerGroupeMur(m, o, def, 0);
}

/** Signature sans la transformation de l'occurrence : ce qui reste quand un mur a seulement été déplacé ou tourné. */
export const sansTransformation = (signature: string): string => signature.replace(/\|T[^|]*\|/, "|T|");

/** Murs du document dont le groupe existe encore (un groupe effacé efface le mur). */
export function mursDuModele(m: Modele): Mur[] {
  return Object.values(m.annotations?.murs ?? {}).filter((w) => m.racine.occurrences[w.occurrence] !== undefined);
}

/** Mur dont le groupe est donné. */
export const murDeOccurrence = (m: Modele, occurrence: Id): Mur | null => mursDuModele(m).find((w) => w.occurrence === occurrence) ?? null;

/** Forme d'un groupe signé : ses sommets et ceux de ses pièces, sans la place du groupe, les matières ni le verrou. */
export const formeSignee = (signature: string): string => geometrieSeule(sansTransformation(signature));

/** Le groupe du mur est-il encore celui qui a été posé ? */
export const murIntact = (m: Modele, w: Mur): boolean => signatureGroupe(m, w.occurrence) === w.signature;

/** Signature réduite à la géométrie : matières et verrou retirés, à chaque niveau de groupe (codex PR #582). */
export const geometrieSeule = (signature: string): string => signature.replace(/\|M[^|]*\|V?/g, "|M|");

/** Même géométrie, à la même place : matières et verrou ne comptent pas. */
export const memeGeometrieSignee = (a: string, b: string): boolean => geometrieSeule(a) === geometrieSeule(b);

/**
 * La géométrie du groupe du mur est-elle encore celle qui a été posée ? Un mur seulement verrouillé ou peint garde ses
 * baies percées : le contrôle de la maquette ne le relève pas, contrairement à la régénération qui, elle, effacerait
 * ces changements.
 */
export function geometrieMurIntacte(m: Modele, w: Mur): boolean {
  const s = signatureGroupe(m, w.occurrence);
  return s !== null && memeGeometrieSignee(s, w.signature);
}

/**
 * (F16, lot 1, Codex #637) Les dimensions du mur sont-elles encore celles de ses paramètres ? Géométrie du groupe
 * inchangée, à la transformation de l'occurrence près, et cette transformation est un déplacement (rotation, symétrie,
 * translation : aucune mise à l'échelle). Un mur étiré ou mis à l'échelle n'a plus l'épaisseur de ses couches.
 */
export function dimensionsMurConservees(m: Modele, w: Mur): boolean {
  const s = signatureGroupe(m, w.occurrence);
  const o = m.racine.occurrences[w.occurrence];
  if (s === null || !o || geometrieSeule(sansTransformation(s)) !== geometrieSeule(sansTransformation(w.signature))) return false;
  const T = o.transformation;
  const col = (i: number) => [T[i]!, T[i + 1]!, T[i + 2]!] as const;
  const pv = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const [a, b, c] = [col(0), col(4), col(8)];
  const e = (x: number, y: number) => Math.abs(x - y) <= 1e-9;
  return e(pv(a, a), 1) && e(pv(b, b), 1) && e(pv(c, c), 1) && e(pv(a, b), 0) && e(pv(a, c), 0) && e(pv(b, c), 0) && e(T[3]!, 0) && e(T[7]!, 0) && e(T[11]!, 0) && e(T[15]!, 1);
}

function validerParametres(p: ParametresMur): ErreurMur | null {
  if (!(Number.isFinite(p.epaisseur) && p.epaisseur > 0)) return "epaisseur";
  if (!(Number.isFinite(p.hauteur) && p.hauteur > 0)) return "hauteur";
  if (!couchesValides(p.couches, p.epaisseur)) return "couches";
  return null;
}

/** Axe nettoyé : points consécutifs confondus retirés, même altitude que le premier ; fermé si le dernier revient au premier. */
export function nettoyerAxe(points: readonly Vec3[]): { readonly axe: Vec3[]; readonly ferme: boolean } | null {
  const z = points[0]?.z ?? 0;
  const axe: Vec3[] = [];
  for (const p of points) if (!axe.length || dist(axe[axe.length - 1]!, { ...p, z }) > 1e-4) axe.push({ x: p.x, y: p.y, z });
  let ferme = false;
  if (axe.length > 3 && dist(axe[0]!, axe[axe.length - 1]!) <= 1e-4) {
    axe.pop();
    ferme = true;
  }
  return axe.length >= 2 ? { axe, ferme } : null;
}

/** Segment de l'axe qui porte une baie entière : origine, direction, abscisses de début et de fin sur le segment. */
export function segmentDeBaie(w: Pick<Mur, "axe" | "ferme">, distance: number, largeur: number): { readonly a: P2; readonly u: P2; readonly s0: number; readonly s1: number; readonly longueur: number } | null {
  let cumul = 0;
  for (const [a, b] of segmentsDe(w)) {
    const L = norme(sous(b, a));
    if (distance >= cumul - 1e-9 && distance + largeur <= cumul + L + 1e-9) return { a, u: unit(sous(b, a)), s0: distance - cumul, s1: distance - cumul + largeur, longueur: L };
    cumul += L;
  }
  return null;
}

/**
 * Altitude de référence de l'allège : niveau fini du niveau du mur (son groupe y est rattaché et le niveau porte un sol
 * fini), sinon pied du mur. Rendue en altitude absolue avec son origine.
 */
export function baseDesBaies(m: Modele, w: Pick<Mur, "axe" | "occurrence">): { readonly z: number; readonly depuis: "fini" | "pied" } {
  const niveau = m.racine.occurrences[w.occurrence]?.niveau;
  const n = niveau ? m.annotations?.niveaux?.[niveau] : undefined;
  const fini = n ? altitudeFinie(n) : null;
  return fini === null ? { z: w.axe[0]?.z ?? 0, depuis: "pied" } : { z: fini, depuis: "fini" };
}

/**
 * Perce une baie de part en part dans le groupe d'un mur (pur ; `null` si la baie ne tient pas dans le mur construit).
 * Baie au-dessus du pied : rectangle tracé sur la face gauche, creusé de l'épaisseur jusqu'à la face opposée. Baie posée
 * au pied (porte) : bande tracée en travers de la face du dessous, creusée de la hauteur de la baie. Le volume retiré est
 * vérifié : largeur × hauteur × épaisseur, sinon la baie est refusée.
 */
function percerBaie(m: Modele, occ: Id, w: Pick<Mur, "axe" | "ferme" | "epaisseur" | "hauteur" | "reference">, b: BaieMur, base: number, bande: { readonly g: number; readonly d: number } = decalages(w)): Modele | null {
  const seg = segmentDeBaie(w, b.distance, b.largeur);
  if (!seg) return null;
  const zp = w.axe[0]?.z ?? 0;
  const z0 = base + b.allege;
  const z1 = z0 + b.hauteur;
  if (z0 < zp - 1e-6 || z1 > zp + w.hauteur - 1e-4) return null;
  const { g, d } = bande;
  const L = gauche(seg.u);
  const pt = (s: number, off: number, z: number): Vec3 => {
    const p = plus(plus(seg.a, fois(seg.u, s)), fois(L, off));
    return { x: p.x, y: p.y, z };
  };
  const avant = volume(m, occ);
  if (avant === null) return null;
  const o = { dans: occ };
  // Coordonnées locales d'un point : abscisse sur le segment, décalage à gauche de l'axe, altitude.
  const local = (p: Vec3) => ({ s: scal(sous(p, seg.a), seg.u), off: scal(sous(p, seg.a), L), z: p.z });
  const dans = (v: number, a: number, c: number) => v >= a - 1e-6 && v <= c + 1e-6;
  let r: Modele;
  try {
    const auPied = z0 <= zp + 1e-6;
    r = auPied
      ? sansRapport(() => ajouterSegments(m, [[pt(seg.s0, g, zp), pt(seg.s0, d, zp)], [pt(seg.s1, g, zp), pt(seg.s1, d, zp)]], o)).modele
      : sansRapport(() => ajouterSegments(m, [[pt(seg.s0, g, z0), pt(seg.s1, g, z0)], [pt(seg.s1, g, z0), pt(seg.s1, g, z1)], [pt(seg.s1, g, z1), pt(seg.s0, g, z1)], [pt(seg.s0, g, z1), pt(seg.s0, g, z0)]], o)).modele;
    const c = contexte(r, occ);
    const face = Object.values(c.faces).find((f) => {
      const pts = f.exterieur.map((s) => local(c.sommets[s]!.position));
      if (f.trous.length || !pts.every((p) => dans(p.s, seg.s0, seg.s1))) return false;
      return auPied ? Math.abs(f.normale.z) > 0.9 && pts.every((p) => Math.abs(p.z - zp) < 1e-6) : Math.abs(f.normale.z) < 1e-6 && pts.every((p) => Math.abs(p.off - g) < 1e-6 && dans(p.z, z0, z1));
    });
    if (!face) return null;
    r = sansRapport(() => pousserTirer(r, face.id, auPied ? -(z1 - zp) : -(g - d), o)).modele;
  } catch {
    return null;
  }
  const apres = volume(r, occ);
  return apres !== null && Math.abs(avant - apres - b.largeur * b.hauteur * (g - d)) <= 1e-6 * Math.max(1, avant) ? r : null;
}

/** Trace des boucles dans un groupe vide (créé dans `parent`, sinon à la racine) et extrude chaque face de la hauteur. */
function extruder(m: Modele, boucles: readonly (readonly Vec3[])[], anneau: boolean, hauteur: number, nom: string, parent?: Id): { modele: Modele; occurrence: Id } {
  const g = sansRapport(() => grouperVide(m, { nom, provenanceMetre: "mur", ...(parent ? { dans: parent } : {}) }));
  let modele = g.modele;
  const occ = g.occurrence;
  // Segments de chaque boucle, dans le groupe : les faces (et le trou d'un mur fermé) naissent de la fermeture.
  for (const b of boucles) for (let i = 0; i < b.length; i++) modele = sansRapport(() => ajouterSegment(modele, b[i]!, b[(i + 1) % b.length]!, { dans: occ })).modele;
  const contenu = () => contexte(modele, occ);
  let faces = Object.values(contenu().faces);
  if (anneau) {
    // Mur fermé d'un seul tenant : la boucle intérieure a aussi créé une face pleine au centre ; elle est retirée.
    const a = faces.find((f) => f.trous.length > 0) ?? faces[0];
    if (!a) return { modele, occurrence: occ };
    const autres = faces.filter((f) => f.id !== a.id).map((f) => f.id);
    if (autres.length) modele = sansRapport(() => effacerEntites(modele, autres, { dans: occ })).modele;
    faces = [contenu().faces[a.id]!];
  }
  for (const f0 of faces) {
    const f = contenu().faces[f0.id];
    if (!f) continue;
    modele = sansRapport(() => pousserTirer(modele, f.id, (f.normale.z >= 0 ? 1 : -1) * hauteur, { dans: occ })).modele;
  }
  return { modele, occurrence: occ };
}

/**
 * Construit le groupe d'un mur depuis son empreinte : sans couche, ses morceaux extrudés dans le groupe ; avec couches,
 * un groupe par couche dans le groupe du mur, nommé d'après la couche (raccordée couche avec couche).
 */
function construire(m: Modele, emp: EmpreinteMur, hauteur: number, couches?: readonly CoucheMur[]): { modele: Modele; occurrence: Id; couches: Id[] } {
  if (!couches?.length || emp.couches.length !== couches.length) return { ...extruder(m, emp.boucles, emp.anneau, hauteur, "Mur"), couches: [] };
  const g = sansRapport(() => grouperVide(m, { nom: "Mur", provenanceMetre: "mur" }));
  let modele = g.modele;
  const ids: Id[] = [];
  for (const [k, c] of couches.entries()) {
    const r = extruder(modele, emp.couches[k]!, emp.anneau, hauteur, c.nom ?? `Couche ${k + 1}`, g.occurrence);
    // (F12, lot 1d) Matière de la couche : posée sur son groupe ; ses faces sans matière la montrent, baies comprises.
    modele = c.materiau ? peindreOccurrences(r.modele, [r.occurrence], c.materiau, { dans: g.occurrence }).modele : r.modele;
    ids.push(r.occurrence);
  }
  return { modele, occurrence: g.occurrence, couches: ids };
}

/** Construit la même empreinte et les mêmes couches que le mur natif, avec la sous-face pour sommet. */
function construireSousToiture(m: Modele, emp: EmpreinteMur, sousFace: SousFacePourMurs, couches?: readonly CoucheMur[]): { modele: Modele; occurrence: Id; couches: Id[]; hauteur: number } | null {
  const liste = couches?.length ? emp.couches : [emp.boucles];
  if ((couches?.length ?? 0) > 0 && liste.length !== couches?.length) return null;
  const parent = couches?.length ? grouperVide(m, { nom: "Mur" }) : null;
  let modele = parent?.modele ?? m;
  let occurrence = parent?.occurrence;
  let hauteur = 0;
  const ids: Id[] = [];
  for (const [i, b] of liste.entries()) {
    const pied = b[0]?.[0]?.z;
    if (pied === undefined) return null;
    const faces = facesMurSousToiture(b, emp.anneau, sousFace.pans);
    if (!faces) return null;
    for (const face of faces) for (const boucle of face) for (const p of boucle) hauteur = Math.max(hauteur, p.z - pied);
    const couche = couches?.[i];
    const g = creerGroupeDepuisFaces(modele, faces, {
      nom: couche ? (couche.nom ?? `Couche ${i + 1}`) : "Mur",
      tolerance: 1e-8,
      ...(couche?.materiau ? { materiau: couche.materiau } : {}),
    });
    if (!estSolide(g.modele, g.occurrence)) return null;
    const c = contexte(g.modele, g.occurrence);
    const cle = (a: Id, b: Id) => a < b ? `${a}/${b}` : `${b}/${a}`;
    const hautes = new Map<string, Vec3[]>();
    for (const f of Object.values(c.faces)) {
      if (f.normale.z <= 1e-9) continue;
      for (let j = 0; j < f.exterieur.length; j++) {
        const k = cle(f.exterieur[j]!, f.exterieur[(j + 1) % f.exterieur.length]!);
        const normales = hautes.get(k) ?? [];
        normales.push(f.normale);
        hautes.set(k, normales);
      }
    }
    const coutures = Object.values(c.aretes).filter((a) => {
      const n = hautes.get(cle(a.a, a.b));
      return n?.length === 2 && dist(n[0]!, n[1]!) < 1e-8;
    }).map((a) => a.id);
    const adouci = coutures.length ? modifierAretes(g.modele, coutures, { adoucie: true }, { dans: g.occurrence }).modele : g.modele;
    if (parent) {
      modele = deplacerVersContexte(adouci, [g.occurrence], parent.occurrence).modele;
      ids.push(g.occurrence);
    } else {
      modele = adouci;
      occurrence = g.occurrence;
    }
  }
  return occurrence && hauteur > 0 ? { modele, occurrence, couches: ids, hauteur } : null;
}

export type ResultatMur = { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[]; readonly jonctions: readonly JonctionMur[] } | { readonly ok: false; readonly erreur: ErreurMur };

/**
 * Pose des murs (un pas d'historique à l'appelant : une seule opération rendue) : chaque tracé devient un mur ; les murs
 * voisins joints en L par leurs extrémités sont régénérés pour l'onglet, sauf s'ils ont été modifiés à la main ou s'ils sont
 * verrouillés (jonction signalée « voisin modifié » ou « voisin verrouillé »).
 */
export function poserMurs(m: Modele, traces: readonly (readonly Vec3[])[], p: ParametresMur): ResultatMur {
  const e = validerParametres(p);
  if (e) return { ok: false, erreur: e };
  const nets = traces.map(nettoyerAxe);
  if (nets.some((n) => n === null) || nets.length === 0) return { ok: false, erreur: "axe" };
  let modele = m;
  const ids: Id[] = [];
  const toutes: JonctionMur[] = [];
  for (const n of nets as { axe: Vec3[]; ferme: boolean }[]) {
    const existants = mursDuModele(modele);
    const nouveau = { axe: n.axe, ferme: n.ferme, epaisseur: p.epaisseur, hauteur: p.hauteur, reference: p.reference, ...(p.couches?.length ? { couches: p.couches } : {}), ...(p.type ? { type: p.type } : {}) };
    const emp = empreinteMur(nouveau, existants);
    if (emp.erreur) return { ok: false, erreur: "aigu" };
    const c = construire(modele, emp, p.hauteur, nouveau.couches);
    modele = c.modele;
    const signature = signatureGroupe(modele, c.occurrence) ?? "";
    let idMur = "";
    modele = modifierAnnotations(modele, (a, id) => {
      idMur = id("w");
      a.murs[idMur] = { ...nouveau, id: idMur, occurrence: c.occurrence, signature };
    }).modele;
    ids.push(idMur);
    toutes.push(...emp.jonctions);
    // Voisins dont l'empreinte change avec le nouveau mur (L, T, nœud), quel que soit l'ordre de tracé : régénérés
    // s'ils sont intacts et libres, sinon la jonction est signalée.
    const r = regenererVoisins(modele, existants, idMur);
    modele = r.modele;
    toutes.push(...r.signales);
  }
  return { ok: true, modele, ids, jonctions: toutes };
}

/**
 * Régénère un mur intact d'après les murs voisins : même identifiant, nouveau groupe qui garde les attributs de l'ancien
 * (nom, balise, matière de l'objet, masquage, repère, données d'extension, niveau ; nom et métadonnées de la définition).
 */
export function regenerer(m: Modele, id: Id): Modele {
  return reconstruireMur(m, id) ?? m;
}

/** Comme `regenerer`, mais `null` quand le mur ne peut pas être reconstruit (angle aigu, baie qui ne tient pas). */
export function reconstruireMur(m: Modele, id: Id): Modele | null {
  const r = reconstruireMurDetail(m, id);
  return typeof r === "string" ? null : r;
}

type ErreurPignon = "mur-absent" | "mur-modifie" | "mur-niveau" | "mur-sous-toiture" | "mur-baie" | "mur-construction" | "mur-verrouille";

function reconstruireMurDetail(m: Modele, id: Id, garderOccurrence = false): Modele | ErreurPignon {
  const w = m.annotations?.murs?.[id];
  if (!w) return "mur-absent";
  // Un mur verrouillé ne change jamais, quelle que soit la commande qui l'atteint.
  if (verrouMur(m, w)) return "mur-verrouille";
  const voisins = mursDuModele(m).filter((x) => x.id !== id);
  const emp = empreinteMur(w, voisins);
  if (emp.erreur) return "mur-construction";
  if (!couchesValides(w.couches, w.epaisseur)) return "mur-construction";
  const ancienne = m.racine.occurrences[w.occurrence];
  const ancienneDef = ancienne ? m.definitions[ancienne.definition] : undefined;
  const niveau = ancienne?.niveau ?? null;
  const profil = w.profilToiture;
  const conserver = !!profil || garderOccurrence;
  if (conserver && (!ancienne || !ancienneDef)) return "mur-absent";
  if (profil && niveau !== profil.niveau) return "mur-niveau";
  // La définition partagée ne doit pas être déplacée avec son voisin ; les verrouillages restent ceux du moteur.
  if (conserver && ancienne && (ancienne.verrouille || nombreOccurrences(m, ancienne.definition) !== 1 ||
    ancienne.transformation.some((v, i) => Math.abs(v - IDENTITE[i]!) > 1e-9))) return "mur-modifie";
  const ajustement = profil ? construireSousToiture(m, emp, profil, w.couches) : null;
  if (profil && !ajustement) return "mur-sous-toiture";
  const c = ajustement ?? construire(conserver ? m : sansRapport(() => effacerEntites(m, [w.occurrence])).modele, emp, w.hauteur, w.couches);
  let modele = c.modele;
  if (niveau) modele = sansRapport(() => rattacherOccurrencesNiveau(modele, [c.occurrence], niveau)).modele;
  // Baies : percées dans l'ordre de leur distance, depuis l'altitude de référence du niveau du mur ; mur en couches :
  // percées dans chaque couche, de sa face gauche à sa face droite.
  const base = baseDesBaies(modele, { axe: w.axe, occurrence: c.occurrence }).z;
  const bords = bordsDesCouches(w);
  const cibles = c.couches.length ? c.couches.map((occ, k) => ({ occ, bande: { g: bords[k]!, d: bords[k + 1]! } })) : [{ occ: c.occurrence, bande: decalages(w) }];
  for (const b of [...(w.baies ?? [])].sort((x, y) => x.distance - y.distance)) {
    for (const cible of cibles) {
      const p = percerBaie(modele, cible.occ, ajustement ? { ...w, hauteur: ajustement.hauteur } : w, b, base, cible.bande);
      // Une baie qui ne tient plus (raccord changé près d'elle) : le mur n'est pas reconstruit, l'ancien reste.
      if (!p) return "mur-baie";
      modele = p;
    }
  }
  let occurrence = c.occurrence;
  if (conserver) {
    const contenu = contexte(modele, c.occurrence);
    // Les axes natifs sont dans le repère du dessin et les groupes reconstruits sont à l'identité. Les appels
    // à l'ajustement refusent un mur transformé ; en régénération surveillée la même règle s'applique.
    modele = remplacerContenuDefinition(modele, w.occurrence, contenu).modele;
    modele = sansRapport(() => effacerEntites(modele, [c.occurrence])).modele;
    occurrence = w.occurrence;
  } else {
    modele = reprendreAttributs(modele, c.occurrence, ancienne, ancienneDef);
  }
  const signature = signatureGroupe(modele, occurrence) ?? "";
  return sansRapport(() => modifierAnnotations(modele, (a) => {
    a.murs[id] = { ...w, occurrence, signature };
    if (ancienne) reporterClassementOccurrence(a, m, w.occurrence, occurrence);
  })).modele;
}

/** Murs explicitement liés, jamais déduits d'un nom d'étage ou de son altitude. */
export function mursLiesToiture(m: Modele, idToiture: Id): readonly Id[] {
  return mursDuModele(m).filter((w) => w.profilToiture?.toiture === idToiture).map((w) => w.id);
}

/** Premier mur qui empêche de suivre la toiture (absent, verrouillé, d'un autre niveau, retouché) ; `null` si tous le peuvent. */
export function refusMursSousToiture(m: Modele, idToiture: Id, ids: readonly Id[], niveau: Id | null): { readonly ok: false; readonly erreur: ErreurPignon; readonly mur?: Id } | null {
  for (const id of ids) {
    const w = m.annotations?.murs?.[id];
    const o = w && m.racine.occurrences[w.occurrence];
    if (!w || !o) return { ok: false, erreur: "mur-absent" };
    if (verrouMur(m, w)) return refusMurVerrouille(id);
    if ((o.niveau ?? null) !== niveau) return { ok: false, erreur: "mur-niveau" };
    if (!murIntact(m, w) || (w.profilToiture && w.profilToiture.toiture !== idToiture)) return { ok: false, erreur: "mur-modifie" };
  }
  return null;
}

/** Ajuste tous les murs ou aucun. Le résultat prend place dans la même transaction native que la toiture. */
export function ajusterMursSousToiture(m: Modele, idToiture: Id, idsMur: readonly Id[], sousFace: SousFacePourMurs): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurPignon; readonly mur?: Id } {
  const ids = [...new Set(idsMur)];
  if (!ids.length) return { ok: true, modele: m };
  const profil = { toiture: idToiture, niveau: sousFace.niveau, pans: sousFace.pans };
  if (!estProfilMurSousToiture(profil)) return { ok: false, erreur: "mur-sous-toiture" };
  const refus = refusMursSousToiture(m, idToiture, ids, sousFace.niveau);
  if (refus) return refus;
  try {
    let modele = modifierAnnotations(m, (a) => {
      for (const id of ids) a.murs[id] = { ...a.murs[id]!, profilToiture: profil };
    }).modele;
    for (const id of ids) {
      const r = reconstruireMurDetail(modele, id);
      if (typeof r === "string") return { ok: false, erreur: r };
      modele = r;
    }
    return { ok: true, modele };
  } catch {
    return { ok: false, erreur: "mur-construction" };
  }
}

/** Détache et rétablit le mur de hauteur nominale, sans déplacer ses références ni perdre de baie. */
export function detacherMursSousToiture(m: Modele, idToiture: Id, idsMur?: readonly Id[]): ReturnType<typeof ajusterMursSousToiture> {
  const lies = mursLiesToiture(m, idToiture);
  const ids = idsMur === undefined ? lies : [...new Set(idsMur)];
  if (!ids.length) return { ok: true, modele: m };
  if (ids.some((id) => !lies.includes(id))) return { ok: false, erreur: "mur-absent" };
  for (const id of ids) {
    const w = m.annotations!.murs![id]!;
    if (verrouMur(m, w)) return refusMurVerrouille(id);
    if (!murIntact(m, w)) return { ok: false, erreur: "mur-modifie" };
  }
  try {
    let modele = modifierAnnotations(m, (a) => {
      for (const id of ids) {
        const { profilToiture: _profil, ...w } = a.murs[id]!;
        a.murs[id] = w;
      }
    }).modele;
    for (const id of ids) {
      const r = reconstruireMurDetail(modele, id, true);
      if (typeof r === "string") return { ok: false, erreur: r };
      modele = r;
    }
    return { ok: true, modele };
  } catch {
    return { ok: false, erreur: "mur-construction" };
  }
}

/** Toitures que l'opération a supprimées. Éclatée ou mise dans un groupe, une toiture est encore dessinée : ses murs la gardent. */
function toituresSupprimees(avant: Modele, apres: Modele): Id[] {
  if (avant.racine.occurrences === apres.racine.occurrences) return [];
  const perdues = Object.values(avant.annotations?.toitures ?? {}).filter((t) => avant.racine.occurrences[t.occurrence] && !apres.racine.occurrences[apres.annotations?.toitures?.[t.id]?.occurrence ?? t.occurrence]);
  if (!perdues.length || Object.keys(apres.racine.faces).some((f) => !avant.racine.faces[f])) return [];
  return perdues.filter((t) => nombreOccurrences(apres, avant.racine.occurrences[t.occurrence]!.definition) === 0).map((t) => t.id);
}

/** (G1-007) Le mur suit une toiture qui n'est plus dans le dessin. Rangée dans un groupe, elle y est encore ; éclatée, elle n'est plus une toiture. */
const toitureDuMurAbsente = (m: Modele, w: Mur): boolean => {
  const t = w.profilToiture && m.annotations?.toitures?.[w.profilToiture.toiture];
  // Seules comptent les définitions encore posées : celle d'un groupe supprimé peut rester en réserve.
  return !!t && !m.racine.occurrences[t.occurrence] && !Object.values(m.definitions).some((d) => d.contenu.occurrences[t.occurrence] && nombreInstances(m, d.id) > 0);
};

/**
 * (G1-007) Le mur sans son lien à une toiture disparue, prêt à être scindé ou joint. Un mur dont la toiture est là, un
 * mur verrouillé ou retouché rend le dessin tel quel : la commande le refuse comme avant.
 */
export function sansToitureDisparue(m: Modele, ids: readonly Id[]): Modele {
  return ids.reduce((modele, id) => {
    const w = modele.annotations?.murs?.[id];
    if (!w?.profilToiture || !toitureDuMurAbsente(modele, w)) return modele;
    const r = detacherMursSousToiture(modele, w.profilToiture.toiture, [id]);
    return r.ok ? r.modele : modele;
  }, m);
}

/**
 * (G1-007) À appeler après chaque opération, dans le même pas d'historique : les murs d'une toiture supprimée reprennent
 * leur hauteur et se scindent de nouveau. Un mur verrouillé ou retouché reste tel quel. Rend `apres` s'il n'y a rien à faire.
 */
export function detacherMursToituresSupprimees(avant: Modele, apres: Modele): Modele {
  const perdues = new Set(toituresSupprimees(avant, apres));
  return perdues.size ? sansToitureDisparue(apres, mursDuModele(apres).filter((w) => w.profilToiture && perdues.has(w.profilToiture.toiture)).map((w) => w.id)) : apres;
}

/** Reporte sur le nouveau groupe les attributs de l'ancien (la géométrie et la transformation restent les nouvelles). */
export function reprendreAttributs(m: Modele, occ: Id, ancienne: Occurrence | undefined, ancienneDef: Definition | undefined): Modele {
  const o = m.racine.occurrences[occ];
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def || !ancienne) return m;
  const { id: _i, definition: _d, transformation: _t, niveau: _n, ...attributs } = ancienne;
  const occurrence: Occurrence = { ...o, ...attributs };
  const definition: Definition = ancienneDef ? { ...ancienneDef, id: def.id, genre: def.genre, contenu: def.contenu } : def;
  return { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [occ]: occurrence } }, definitions: { ...m.definitions, [def.id]: definition } };
}

/**
 * Régénère les murs dont l'empreinte change entre l'état `avant` des murs et l'état actuel (nouveau mur posé, mur déplacé) :
 * ceux qui sont intacts sont reconstruits ; les autres sont signalés « voisin modifié » ou « voisin verrouillé ». `exclus` :
 * murs déjà traités.
 */
export function regenererVoisins(m: Modele, avant: readonly Mur[], ...exclus: readonly Id[]): { readonly modele: Modele; readonly signales: readonly JonctionMur[] } {
  let modele = m;
  const signales: JonctionMur[] = [];
  const maintenant = mursDuModele(m);
  for (const w of maintenant) {
    if (exclus.includes(w.id)) continue;
    const ancien = avant.find((x) => x.id === w.id) ?? w;
    const e0 = empreinteMur(ancien, avant.filter((x) => x.id !== w.id));
    const e1 = empreinteMur(w, maintenant.filter((x) => x.id !== w.id));
    if (JSON.stringify([e0.boucles, e0.couches]) === JSON.stringify([e1.boucles, e1.couches])) continue;
    const verrou = verrouMur(modele, w);
    if (verrou || !murIntact(modele, w)) {
      signales.push(verrou ? "voisin-verrouille" : "voisin-modifie");
      continue;
    }
    modele = regenerer(modele, w.id);
  }
  return { modele, signales };
}

/**
 * (D4-F5-027) Change les couches d'un mur posé (Info entité) : l'épaisseur devient leur somme ; `null` retire les couches
 * et garde l'épaisseur. Le mur et ses voisins sont reconstruits en un pas ; un mur modifié à la main est refusé.
 */
export function modifierCouchesMur(m: Modele, id: Id, couches: readonly CoucheMur[] | null): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurMur | "modifie" | "percement" } | RefusMurVerrouille {
  const w = m.annotations?.murs?.[id];
  if (!w || !m.racine.occurrences[w.occurrence]) return { ok: false, erreur: "absent" };
  if (verrouMur(m, w)) return refusMurVerrouille(id);
  if (!murIntact(m, w)) return { ok: false, erreur: "modifie" };
  const epaisseur = couches ? couches.reduce((t, c) => t + c.epaisseur, 0) : w.epaisseur;
  if (couches && !couchesValides(couches, epaisseur)) return { ok: false, erreur: "couches" };
  const avant = mursDuModele(m);
  const ecrit = modifierAnnotations(m, (a) => {
    // Couches changées à la main : le mur quitte son type (types-murs.ts le lui remet quand le type les impose).
    const { couches: _c, type: _t, ...reste } = a.murs[id]!;
    a.murs[id] = couches ? { ...reste, epaisseur, couches: [...couches] } : reste;
  }).modele;
  const r = reconstruireMur(ecrit, id);
  if (!r) return { ok: false, erreur: "percement" };
  return { ok: true, modele: regenererVoisins(r, avant, id).modele };
}

/**
 * Murs verrouillés qu'une opération (`avant` → `apres`) a laissés tels quels alors que leur raccord change : un mur posé,
 * déplacé, scindé, joint ou d'une autre épaisseur les touche, ou la toiture qu'ils suivaient est supprimée. La disparition
 * d'un voisin ne compte pas.
 */
export function mursVerrouillesLaisses(avant: Modele, apres: Modele): Id[] {
  const sansToiture = new Set(toituresSupprimees(avant, apres));
  if (avant.annotations?.murs === apres.annotations?.murs && !sansToiture.size) return [];
  const anciens = mursDuModele(avant), actuels = mursDuModele(apres), presents = new Set(actuels.map((w) => w.id));
  return actuels.filter((w) => {
    if (w.profilToiture && sansToiture.has(w.profilToiture.toiture)) return verrouMur(apres, w) !== null;
    const w0 = verrouMur(apres, w) ? anciens.find((x) => x.id === w.id) : undefined;
    if (!w0 || w0.occurrence !== w.occurrence) return false;
    const forme = (x: Mur, murs: readonly Mur[]) => {
      const e = empreinteMur(x, murs.filter((y) => y.id !== x.id && presents.has(y.id)));
      return JSON.stringify([e.boucles, e.couches]);
    };
    return forme(w0, anciens) !== forme(w, actuels);
  }).map((w) => w.id);
}

/** Déplacement dans le plan (translation, rotation autour de la verticale) : seul mouvement qu'un mur suit. */
export function deplacementPlan(T: Matrice4): boolean {
  const e = (x: number, y: number) => Math.abs(x - y) <= 1e-9;
  return e(T[2]!, 0) && e(T[6]!, 0) && e(T[8]!, 0) && e(T[9]!, 0) && e(T[10]!, 1) && e(T[0]!, T[5]!) && e(T[1]!, -T[4]!) && e(T[0]! ** 2 + T[4]! ** 2, 1) && e(T[12]!, 0) && e(T[13]!, 0) && e(T[14]!, 0) && e(T[15]!, 1);
}

/**
 * (D4-F5-027) Après une opération : un mur dont le groupe a seulement été déplacé ou tourné dans le plan reprend son axe
 * déplacé et est reconstruit ; ses jonctions et celles de ses voisins sont recalculées, dans le même pas. Un mur modifié
 * autrement reste tel quel (jamais régénéré). Rend `apres` inchangé (même objet) s'il n'y a rien à faire.
 */
export function suivreMursDeplaces(apres: Modele): Modele {
  return suivreMursDeplacesAvecOccurrences(apres).modele;
}

/**
 * Comme `suivreMursDeplaces`, avec la correspondance des occurrences remplacées (ancienne → nouvelle) : un mur reconstruit
 * change d'occurrence, la sélection et les cibles retenues par un outil doivent la suivre.
 */
export function suivreMursDeplacesAvecOccurrences(apres: Modele): { readonly modele: Modele; readonly occurrences: Readonly<Record<Id, Id>> } {
  const murs = mursDuModele(apres);
  const deplaces = murs.filter((w) => {
    // Un pignon déplacé manuellement ne suit pas une sous-face demeurée dans l'ancien repère.
    if (w.profilToiture) return false;
    const sig = signatureGroupe(apres, w.occurrence);
    const o = apres.racine.occurrences[w.occurrence];
    return sig !== null && o !== undefined && sig !== w.signature && sansTransformation(sig) === sansTransformation(w.signature) && deplacementPlan(o.transformation);
  });
  if (!deplaces.length) return { modele: apres, occurrences: {} };
  // Tous les axes déplacés d'abord : chaque mur se raccorde ensuite à la position nouvelle de ses voisins déplacés avec lui.
  let modele = modifierAnnotations(apres, (a) => {
    for (const w of deplaces) {
      const T = apres.racine.occurrences[w.occurrence]!.transformation;
      a.murs[w.id] = { ...a.murs[w.id]!, axe: w.axe.map((p) => appliquer(T, p)) };
    }
  }).modele;
  const faits: Id[] = [];
  for (const w of deplaces) {
    const r = reconstruireMur(modele, w.id);
    if (r) {
      modele = r;
      faits.push(w.id);
    }
  }
  if (!faits.length) return { modele: apres, occurrences: {} };
  // Un mur qui n'a pas pu être reconstruit garde son axe d'origine (son groupe reste déplacé, comme avant).
  const restes = deplaces.filter((w) => !faits.includes(w.id));
  if (restes.length) {
    modele = modifierAnnotations(modele, (a) => {
      for (const w of restes) a.murs[w.id] = { ...a.murs[w.id]!, axe: w.axe };
    }).modele;
  }
  const fin = regenererVoisins(modele, murs, ...faits).modele;
  const occurrences: Record<Id, Id> = {};
  for (const w of murs) {
    const n = fin.annotations?.murs?.[w.id]?.occurrence;
    if (n && n !== w.occurrence) occurrences[w.occurrence] = n;
  }
  return { modele: fin, occurrences };
}

/** Jonctions d'un mur posé, recalculées d'après ses voisins actuels (Info entité). */
export function jonctionsDuMur(m: Modele, w: Mur): { readonly angle: number; readonly te: number; readonly croix: number; readonly nonResolues: readonly LieuJonction[] } {
  const e = empreinteMur(w, mursDuModele(m).filter((x) => x.id !== w.id));
  const n = (k: JonctionMur) => e.jonctions.filter((x) => x === k).length;
  return { angle: n("angle"), te: n("te"), croix: n("croix"), nonResolues: e.lieux.filter((l) => l.jonction === "noeud" || l.jonction === "couches") };
}

/** (D4-F5-027) Jonctions non résolues de tous les murs (marques du dessin), une par lieu et par motif. */
export function jonctionsNonResolues(m: Modele): { readonly mur: Id; readonly lieu: LieuJonction; readonly z: number }[] {
  const murs = mursDuModele(m);
  const vus = new Set<string>();
  const res: { mur: Id; lieu: LieuJonction; z: number }[] = [];
  for (const w of murs) {
    for (const l of jonctionsDuMur(m, w).nonResolues) {
      const z = w.axe[0]?.z ?? 0;
      const cle = `${l.jonction}@${Math.round(l.x * 1e4)},${Math.round(l.y * 1e4)},${Math.round(z * 1e4)}`;
      if (vus.has(cle)) continue;
      vus.add(cle);
      res.push({ mur: w.id, lieu: l, z });
    }
  }
  return res;
}

/** Longueur de l'axe d'un mur (m). */
export function longueurAxe(w: Pick<Mur, "axe" | "ferme">): number {
  return segmentsDe(w).reduce((s, [a, b]) => s + norme(sous(b, a)), 0);
}

/** Mur reçu (document, delta) : jamais cru sur parole. */
export function estMur(id: Id, v: unknown): v is Mur {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const w = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const point = (p: unknown): boolean => typeof p === "object" && p !== null && fini((p as Vec3).x) && fini((p as Vec3).y) && fini((p as Vec3).z);
  return (
    w["id"] === id &&
    Array.isArray(w["axe"]) &&
    w["axe"].length >= 2 &&
    w["axe"].length <= 10000 &&
    w["axe"].every(point) &&
    typeof w["ferme"] === "boolean" &&
    fini(w["epaisseur"]) &&
    w["epaisseur"] > 0 &&
    fini(w["hauteur"]) &&
    w["hauteur"] > 0 &&
    (REFERENCES_MUR as readonly unknown[]).includes(w["reference"]) &&
    typeof w["occurrence"] === "string" &&
    typeof w["signature"] === "string" &&
    (w["couches"] === undefined || (Array.isArray(w["couches"]) && w["couches"].every((c: unknown) => typeof c === "object" && c !== null && !Array.isArray(c) && Object.keys(c).every((k) => k === "nom" || k === "epaisseur" || k === "materiau")) && couchesValides(w["couches"] as CoucheMur[], w["epaisseur"] as number))) &&
    (w["type"] === undefined || (typeof w["type"] === "string" && w["type"].length > 0 && w["type"].length <= 40)) &&
    (w["profilToiture"] === undefined || estProfilMurSousToiture(w["profilToiture"])) &&
    (w["baies"] === undefined || (Array.isArray(w["baies"]) && w["baies"].length <= 1000 && w["baies"].every(estBaie)))
  );
}

export const GENRES_BAIE = ["fenetre", "porte", "porte-fenetre", "ouverture"] as const;

/** Baie reçue (document, delta) : jamais crue sur parole. */
export function estBaie(v: unknown): v is BaieMur {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const b = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  return (
    typeof b["id"] === "string" &&
    b["id"].length > 0 &&
    b["id"].length <= 40 &&
    (GENRES_BAIE as readonly unknown[]).includes(b["genre"]) &&
    fini(b["distance"]) &&
    b["distance"] >= 0 &&
    fini(b["largeur"]) &&
    b["largeur"] > 0 &&
    fini(b["hauteur"]) &&
    b["hauteur"] > 0 &&
    fini(b["allege"]) &&
    b["allege"] >= 0 &&
    (b["vantaux"] === 1 || b["vantaux"] === 2) &&
    (b["main"] === "gauche" || b["main"] === "droite") &&
    (b["cote"] === "gauche" || b["cote"] === "droite") &&
    (b["menuiserie"] === undefined || (typeof b["menuiserie"] === "string" && b["menuiserie"].length > 0 && b["menuiserie"].length <= 40)) &&
    (b["repere"] === undefined || (typeof b["repere"] === "string" && b["repere"].trim().length > 0 && b["repere"].length <= 16))
  );
}

/**
 * Chaînes d'arêtes (Murs depuis les arêtes) : les arêtes données de la racine, ordonnées en polylignes continues
 * (une boucle revient à son premier point). Arêtes non horizontales ignorées.
 */
export function chainesDAretes(m: Modele, aretes: readonly Id[]): Vec3[][] {
  const c = m.racine;
  const pos = (s: Id) => c.sommets[s]!.position;
  const restantes = new Set(aretes.filter((a) => c.aretes[a] && Math.abs(pos(c.aretes[a]!.a).z - pos(c.aretes[a]!.b).z) < 1e-6));
  const chaines: Vec3[][] = [];
  while (restantes.size) {
    const premiere = [...restantes][0]!;
    restantes.delete(premiere);
    const ar = c.aretes[premiere]!;
    const ids: Id[] = [ar.a, ar.b];
    const prolonger = (bout: "debut" | "fin") => {
      for (;;) {
        const s = bout === "fin" ? ids[ids.length - 1]! : ids[0]!;
        const suivante = [...restantes].find((a) => c.aretes[a]!.a === s || c.aretes[a]!.b === s);
        if (!suivante) return;
        restantes.delete(suivante);
        const x = c.aretes[suivante]!;
        const autre = x.a === s ? x.b : x.a;
        if (bout === "fin") ids.push(autre);
        else ids.unshift(autre);
      }
    };
    prolonger("fin");
    prolonger("debut");
    chaines.push(ids.map(pos));
  }
  return chaines;
}

/** Supprime l'annotation d'un mur (sa géométrie reste, comme un groupe ordinaire). */
export function oublierMur(m: Modele, id: Id): Modele {
  if (!m.annotations?.murs?.[id]) return m;
  return modifierAnnotations(m, (a) => {
    delete a.murs[id];
  }).modele;
}
