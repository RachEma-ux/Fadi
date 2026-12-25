/**
 * Élévations développées cotées (cas 4 du catalogue des extensions, lot C1, étape 8 : D5-F6-032 ; maquettes
 * `cas-4/maquettes/c1-etape-8a-choisir-murs.png` et `c1-etape-8b-elevation-feuille.png`). Pur : ni React, ni DOM.
 *
 * Un à trois murs raccordés bout à bout (L, U) sont déroulés à plat côte à côte, vus d'un côté : leur nu de ce côté,
 * un pli à chaque angle. Les objets (groupes et composants de la racine) dont le dos est à `profondeur` au plus du nu
 * sont dessinés par leur contour vu, avec leur **numéro** — celui de la numérotation en série, premier mot de leur nom ;
 * un objet sans numéro est **signalé**, jamais numéroté d'office. Cotes en chaîne au millimètre depuis l'extrémité gauche
 * du déroulé (angle 0), cote par mur et cote totale ; hauteurs depuis le sol fini du niveau du premier mur, sinon depuis
 * son niveau brut, sinon depuis le pied du mur (le titre le dit). La vue est recalculée du modèle à chaque composition.
 */
import type { ElevationVue, Mur } from "./annotations.js";
import { type Contexte, type Id, type Matrice4, type Modele, IDENTITE, appliquer, composer } from "./geometrie-libre.js";
import { decalages, mursDuModele } from "./murs.js";
import { entitesCachees } from "./variantes-vue.js";

/** Profondeur proposée (m) : choix du maître d'ouvrage (29.11.2026, 13b), modifiable dans le panneau. */
export const PROFONDEUR_ELEVATION_DEFAUT = 0.05;
export const PROFONDEUR_ELEVATION_MAX = 10;
export const MURS_ELEVATION_MAX = 3;
export const NOM_ELEVATION_MAX = 40;
/** Tolérance (m) : un objet posé contre le nu, à un dixième de millimètre près, est « contre le mur ». */
const TOLERANCE_NU = 1e-4;
const TOLERANCE_RACCORD = 1e-4;

export type ErreurElevation = "murs" | "absent" | "raccord" | "profondeur" | "nom";

interface P2 {
  readonly x: number;
  readonly y: number;
}
const sous = (a: P2, b: P2): P2 => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: P2, b: P2): P2 => ({ x: a.x + b.x, y: a.y + b.y });
const fois = (a: P2, k: number): P2 => ({ x: a.x * k, y: a.y * k });
const croix = (a: P2, b: P2): number => a.x * b.y - a.y * b.x;
const pscal = (a: P2, b: P2): number => a.x * b.x + a.y * b.y;
const norme = (a: P2): number => Math.hypot(a.x, a.y);
const unit = (a: P2): P2 => fois(a, 1 / norme(a));
const gauche = (d: P2): P2 => ({ x: -d.y, y: d.x });
const meme = (a: P2, b: P2): boolean => norme(sous(a, b)) <= TOLERANCE_RACCORD;

/** Un segment d'axe parcouru dans le sens du déroulé, avec les paramètres de son mur. */
interface SegmentAxe {
  readonly a: P2;
  readonly b: P2;
  readonly mur: Mur;
  /** Vrai si le segment est lu à rebours du tracé du mur (ses décalages gauche / droite s'échangent alors). */
  readonly inverse: boolean;
}

/** Axes des murs chaînés dans l'ordre donné, chaque mur parcouru dans le sens qui le raccorde au suivant ; `null` sinon. */
function chainer(murs: readonly Mur[]): SegmentAxe[] | null {
  if (!murs.length) return null;
  const points = murs.map((w) => w.axe.map((p) => ({ x: p.x, y: p.y })));
  if (murs.some((w) => w.ferme)) return null;
  // Sens de chaque mur : le premier est retourné s'il ne touche le second que par son début.
  const sens: boolean[] = murs.map(() => true);
  if (murs.length > 1) {
    const [p0, p1] = [points[0]!, points[1]!];
    const fin0 = p0[p0.length - 1]!;
    const deb0 = p0[0]!;
    const bouts1 = [p1[0]!, p1[p1.length - 1]!];
    if (bouts1.some((q) => meme(fin0, q))) sens[0] = true;
    else if (bouts1.some((q) => meme(deb0, q))) sens[0] = false;
    else return null;
  }
  for (let i = 1; i < murs.length; i++) {
    const prec = sens[i - 1] ? points[i - 1]! : [...points[i - 1]!].reverse();
    const bout = prec[prec.length - 1]!;
    const p = points[i]!;
    if (meme(p[0]!, bout)) sens[i] = true;
    else if (meme(p[p.length - 1]!, bout)) sens[i] = false;
    else return null;
  }
  const segs: SegmentAxe[] = [];
  murs.forEach((w, i) => {
    const p = sens[i] ? points[i]! : [...points[i]!].reverse();
    for (let k = 1; k < p.length; k++) if (!meme(p[k - 1]!, p[k]!)) segs.push({ a: p[k - 1]!, b: p[k]!, mur: w, inverse: !sens[i] });
  });
  return segs.length ? segs : null;
}

/** Côté intérieur du linéaire (celui vers lequel il tourne) ; un mur droit : la gauche du tracé. */
export function coteInterieur(m: Modele, murs: readonly Id[]): "gauche" | "droite" {
  const ms = murs.map((id) => m.annotations?.murs?.[id]).filter((w): w is Mur => !!w);
  const segs = chainer(ms);
  if (!segs) return "gauche";
  let tour = 0;
  for (let i = 1; i < segs.length; i++) tour += croix(unit(sous(segs[i - 1]!.b, segs[i - 1]!.a)), unit(sous(segs[i]!.b, segs[i]!.a)));
  return tour < -1e-9 ? "droite" : "gauche";
}

/** Contrôle une élévation (murs existants, raccordés bout à bout, ouverts, même altitude ; profondeur ; nom). */
export function verifierElevation(m: Modele, e: ElevationVue): ErreurElevation | null {
  if (typeof e.nom !== "string" || e.nom.trim() === "" || e.nom.length > NOM_ELEVATION_MAX) return "nom";
  if (!Array.isArray(e.murs) || e.murs.length < 1 || e.murs.length > MURS_ELEVATION_MAX || new Set(e.murs).size !== e.murs.length) return "murs";
  if (e.cote !== "gauche" && e.cote !== "droite") return "murs";
  if (typeof e.profondeur !== "number" || !Number.isFinite(e.profondeur) || e.profondeur < 0 || e.profondeur > PROFONDEUR_ELEVATION_MAX) return "profondeur";
  const ms = e.murs.map((id) => m.annotations?.murs?.[id]);
  if (ms.some((w) => !w)) return "absent";
  const murs = ms as Mur[];
  const z = murs[0]!.axe[0]?.z ?? 0;
  if (murs.some((w) => w.ferme || Math.abs((w.axe[0]?.z ?? 0) - z) > TOLERANCE_RACCORD)) return "raccord";
  return chainer(murs) ? null : "raccord";
}

/** Forme reçue (document, delta) : jamais crue sur parole. */
export function estElevationVue(v: unknown): v is ElevationVue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e["nom"] === "string" &&
    e["nom"].trim() !== "" &&
    e["nom"].length <= NOM_ELEVATION_MAX &&
    Array.isArray(e["murs"]) &&
    e["murs"].length >= 1 &&
    e["murs"].length <= MURS_ELEVATION_MAX &&
    e["murs"].every((x) => typeof x === "string") &&
    (e["cote"] === "gauche" || e["cote"] === "droite") &&
    typeof e["profondeur"] === "number" &&
    Number.isFinite(e["profondeur"]) &&
    e["profondeur"] >= 0 &&
    e["profondeur"] <= PROFONDEUR_ELEVATION_MAX &&
    Object.keys(e).every((k) => ["nom", "murs", "cote", "profondeur"].includes(k))
  );
}

/** Numéro d'un objet : premier mot de son nom s'il finit par un chiffre (« C.01 Bas évier » → « C.01 ») ; sinon `null`. */
export function numeroObjet(nom: string | undefined): string | null {
  const t = (nom ?? "").trim().split(/\s+/)[0] ?? "";
  return /\d$/.test(t) ? t : null;
}

/** Sommets (monde) d'une occurrence de la racine, sous-objets compris. */
function sommetsMonde(m: Modele, occurrence: Id): { x: number; y: number; z: number }[] {
  const o = m.racine.occurrences[occurrence];
  const pts: { x: number; y: number; z: number }[] = [];
  const visiter = (c: Contexte, M: Matrice4, profondeur: number): void => {
    if (profondeur > 32) return;
    for (const s of Object.values(c.sommets)) pts.push(appliquer(M, s.position));
    for (const so of Object.values(c.occurrences)) {
      const d = m.definitions[so.definition];
      if (d) visiter(d.contenu, composer(M, so.transformation), profondeur + 1);
    }
  };
  const d = o ? m.definitions[o.definition] : undefined;
  if (o && d) visiter(d.contenu, composer(IDENTITE, o.transformation), 0);
  return pts;
}

/** Un mur (ou un pan de mur en L) déroulé : abscisses de son nu dans le déroulé. */
export interface PanDeroule {
  readonly mur: Id;
  readonly x0: number;
  readonly x1: number;
  /** Pied et tête du mur, relatifs à la référence des hauteurs (m). */
  readonly bas: number;
  readonly haut: number;
}
/** Un objet vu sur un pan : contour dans le déroulé (m), numéro ou `null` (signalé). */
export interface ObjetDeroule {
  readonly occurrence: Id;
  readonly numero: string | null;
  readonly x0: number;
  readonly x1: number;
  readonly bas: number;
  readonly haut: number;
}
export interface ElevationProjetee {
  readonly longueur: number;
  readonly pans: readonly PanDeroule[];
  /** Abscisses des plis (angles entre deux pans). */
  readonly plis: readonly number[];
  /** Abscisses des extrémités de chaque mur dans le déroulé (cote par mur). */
  readonly murs: readonly { readonly mur: Id; readonly x0: number; readonly x1: number }[];
  readonly objets: readonly ObjetDeroule[];
  /** Référence des hauteurs : sol fini du niveau, niveau brut, ou pied du mur ; nom du niveau s'il y en a un. */
  readonly reference: { readonly genre: "fini" | "brut" | "pied"; readonly niveau: string | null; readonly z: number };
}

/**
 * Projette une élévation développée (m). Le déroulé se lit de gauche à droite pour qui regarde les murs depuis le côté
 * vu ; chaque pan est le nu de ce côté, raccordé aux pans voisins à l'intersection des nus (angle intérieur ou extérieur).
 */
export function projeterElevation(m: Modele, e: ElevationVue): ElevationProjetee | null {
  if (verifierElevation(m, e)) return null;
  const murs = e.murs.map((id) => m.annotations!.murs![id]!);
  const segs = chainer(murs)!;
  const s = e.cote === "gauche" ? 1 : -1;
  // Nu du côté vu de chaque segment : droite décalée vers ce côté.
  const nus = segs.map((g) => {
    const d = unit(sous(g.b, g.a));
    // Décalages du tracé d'origine (le long de sa normale gauche) ; lu à rebours, la normale s'inverse et les côtés
    // s'échangent : gauche = −droite d'origine, droite = −gauche d'origine.
    const brut = decalages(g.mur);
    const { g: dg, d: dd } = g.inverse ? { g: -brut.d, d: -brut.g } : brut;
    const o = s > 0 ? dg : dd;
    const n = gauche(d);
    return { a: plus(g.a, fois(n, o)), b: plus(g.b, fois(n, o)), d, vers: fois(n, s), mur: g.mur };
  });
  // Coins du nu : intersection des nus voisins (parallèles : le point décalé du raccord).
  const coins: P2[] = [nus[0]!.a];
  for (let i = 1; i < nus.length; i++) {
    const u = nus[i - 1]!;
    const v = nus[i]!;
    const k = croix(u.d, v.d);
    coins.push(Math.abs(k) < 1e-12 ? u.b : plus(u.a, fois(u.d, croix(sous(v.a, u.a), v.d) / k)));
  }
  coins.push(nus[nus.length - 1]!.b);
  // Ordre de lecture : le tracé va vers la gauche de qui regarde son côté gauche, vers sa droite sinon.
  const ordre = nus.map((_, i) => i);
  if (s > 0) ordre.reverse();
  let x = 0;
  const pans: (PanDeroule & { a: P2; b: P2; vers: P2 })[] = [];
  // Référence des hauteurs : niveau du premier mur.
  const occ0 = m.racine.occurrences[murs[0]!.occurrence];
  const niv = occ0?.niveau ? m.annotations?.niveaux?.[occ0.niveau] : undefined;
  const z0 = murs[0]!.axe[0]?.z ?? 0;
  const reference = niv ? (niv.solFini !== undefined ? { genre: "fini" as const, niveau: niv.nom, z: niv.altitude + niv.solFini } : { genre: "brut" as const, niveau: niv.nom, z: niv.altitude }) : { genre: "pied" as const, niveau: null, z: z0 };
  const plis: number[] = [];
  for (const i of ordre) {
    const a = s > 0 ? coins[i + 1]! : coins[i]!;
    const b = s > 0 ? coins[i]! : coins[i + 1]!;
    const l = norme(sous(b, a));
    const w = nus[i]!.mur;
    const zb = w.axe[0]?.z ?? 0;
    if (pans.length) plis.push(x);
    pans.push({ mur: w.id, x0: x, x1: x + l, bas: zb - reference.z, haut: zb + w.hauteur - reference.z, a, b, vers: nus[i]!.vers });
    x += l;
  }
  // Cote par mur : un mur en L compte plusieurs pans consécutifs.
  const parMur: { mur: Id; x0: number; x1: number }[] = [];
  for (const p of pans) {
    const dernier = parMur[parMur.length - 1];
    if (dernier && dernier.mur === p.mur) dernier.x1 = p.x1;
    else parMur.push({ mur: p.mur, x0: p.x0, x1: p.x1 });
  }
  // Objets : groupes et composants de la racine (hors murs, objets masqués et autres variantes), dos à `profondeur` au plus du nu.
  const occMurs = new Set(mursDuModele(m).map((w) => w.occurrence));
  const cachees = entitesCachees(m);
  const objets: ObjetDeroule[] = [];
  for (const o of Object.values(m.racine.occurrences)) {
    if (occMurs.has(o.id) || o.masquee || cachees.has(o.id)) continue;
    const pts = sommetsMonde(m, o.id);
    if (!pts.length) continue;
    // Pan qui porte l'objet : celui dont le nu est le plus proche du dos de l'objet, l'objet devant lui.
    let choix: ObjetDeroule | null = null;
    let meilleur = Infinity;
    for (const p of pans) {
      const t = unit(sous(p.b, p.a));
      const lp = norme(sous(p.b, p.a));
      const dists = pts.map((q) => pscal(sous(q, p.a), p.vers));
      const dos = Math.min(...dists);
      if (dos < -TOLERANCE_NU || dos > e.profondeur + TOLERANCE_NU) continue;
      const ts = pts.map((q) => pscal(sous(q, p.a), t));
      const t0 = Math.max(0, Math.min(...ts));
      const t1 = Math.min(lp, Math.max(...ts));
      if (t1 - t0 < 1e-6) continue;
      const zs = pts.map((q) => q.z - reference.z);
      const bas = Math.max(p.bas, Math.min(...zs));
      const haut = Math.min(p.haut, Math.max(...zs));
      if (haut - bas < 1e-6) continue;
      if (dos < meilleur) {
        meilleur = dos;
        choix = { occurrence: o.id, numero: numeroObjet(o.nom), x0: p.x0 + t0, x1: p.x0 + t1, bas, haut };
      }
    }
    if (choix) objets.push(choix);
  }
  objets.sort((a, b) => a.x0 - b.x0 || a.bas - b.bas);
  return { longueur: x, pans: pans.map(({ mur, x0, x1, bas, haut }) => ({ mur, x0, x1, bas, haut })), plis, murs: parMur, objets, reference };
}

/** Valeur d'une cote en millimètres entiers, milliers séparés par une espace fine (« 4 380 »). */
export const texteMillimetres = (m: number): string => String(Math.round(m * 1000)).replace(/\B(?=(\d{3})+$)/g, " ");

/** Abscisses d'une chaîne de cotes : bornes triées, doublons (moins d'un demi-millimètre) retirés. */
export function chaine(valeurs: readonly number[]): number[] {
  const v = [...valeurs].sort((a, b) => a - b);
  const r: number[] = [];
  for (const x of v) if (!r.length || x - r[r.length - 1]! >= 5e-4) r.push(x);
  return r;
}

/** Compte des objets montrés : numérotés et sans numéro (signalés). */
export function compteObjets(p: ElevationProjetee): { readonly numerotes: number; readonly sansNumero: number } {
  const n = p.objets.filter((o) => o.numero !== null).length;
  return { numerotes: n, sansNumero: p.objets.length - n };
}
