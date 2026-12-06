/**
 * (C2, volet D, D4c) Repérage sur la feuille (point 70 : D7-F11-212, -110, D7-R-003, D7-F11-100, -159) : points
 * coordonnés et leur tableau, carroyage, notes repérées et leur légende, surfaces hachurées avec aire, symboles 2D du
 * gabarit et flèches de principe. Tout appartient à la feuille ou à la fenêtre (rien dans le modèle 3D) ; la table des
 * notes est une table du projet. Rien n'est inventé : sans point de base, pas de coordonnées projetées ni de carroyage
 * (« système non déclaré ») ; sans descriptif, une note vaut « article non lié » ; aucun symbole ni motif fourni par Fadi.
 * Pur : ni DOM ni React.
 */
import type { Feuille, FenetreVue } from "./annotations.js";
import type { AnnotationsVue } from "./annotations-vues.js";
import type { Id, Modele } from "./geometrie-libre.js";
import type { P2 } from "./plan-vectoriel.js";
import { type PointDeBase, versProjete } from "./point-de-base.js";
import type { Vec3 } from "./vecteur.js";

// ---------------------------------------------------------------------------------------------------------------
// Types

/** Point coordonné posé dans une fenêtre : numéro (P1, P2… uniques sur la feuille) et point du modèle. */
export interface PointCoordonne {
  readonly numero: number;
  readonly p: Vec3;
  /** Sommet stable du modèle pour les poses D5 ; les anciens points restent fixes. */
  readonly sommet?: Id;
}
/** Tableau des points coordonnés posé sur la feuille (coin haut gauche, mm) ; système local ou projeté. */
export interface TableauPoints {
  readonly x: number;
  readonly y: number;
  readonly systeme: "local" | "projete";
}
/** Note du projet (table du projet) : code, texte, lot ; article du descriptif facultatif ; matière ou type proposant la note. */
export interface NoteProjet {
  readonly id: Id;
  readonly code: string;
  readonly texte: string;
  readonly lot: string;
  readonly article?: string;
  readonly materiau?: Id;
  readonly typeMur?: Id;
}
/** Note posée dans une fenêtre : bulle reliée au point visé, décalée de `decalage` (mm papier). */
export interface NotePosee {
  readonly id: string;
  readonly note: Id;
  readonly p: Vec3;
  readonly decalage: P2;
}
/** Surface hachurée d'une fenêtre : contour (m, repère de la vue), motif du document, légende ; l'aire est calculée. */
export interface SurfaceFenetre {
  readonly id: string;
  readonly contour: readonly P2[];
  readonly motif?: Id;
  readonly legende: string;
}
/** Symbole 2D du gabarit d'agence : dessin SVG, taille en mm papier, ou en mètres réels (`reel`). */
export interface SymboleGabarit {
  readonly nom: string;
  readonly svg: string;
  readonly taille: number;
  readonly reel?: true;
  readonly categorie?: "detail-type";
}
/** Ancrage D5a en mètres dans le repère du détail, sans modifier le lien d'échelle D4c. */
export interface AncrageSymboleDetail {
  readonly fenetre: string;
  readonly point: P2;
  readonly orphelin?: true;
}

/** Symbole posé sur la feuille (centre en mm) ; taille en mm papier, ou en mètres réels à l'échelle de `fenetre`. */
export interface SymbolePose {
  readonly id: string;
  readonly nom: string;
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly taille: number;
  readonly fenetre?: string;
  readonly ancrageDetail?: AncrageSymboleDetail;
}
/** Flèche de principe : polyligne en mm papier, pointe au dernier point. */
export interface FlechePrincipe {
  readonly id: string;
  readonly points: readonly P2[];
}

/** Libellés D4c (français, langue source) ; l'interface fournit leur traduction. */
export const LIBELLES_D4C = {
  systemeNonDeclare: "système non déclaré",
  articleNonLie: "article non lié",
  notes: "Notes",
  points: "Points coordonnés",
  local: "Repère local de la Planche, origine du dessin",
  projete: "Système {systeme}, origine E {e} N {n}",
  nonEvaluee: "non évaluée",
  aire: "{legende} · {aire} m²",
};
export type LibellesD4c = typeof LIBELLES_D4C;

export const POINTS_MAX = 500;
export const NOTES_MAX = 500;
export const NOTES_POSEES_MAX = 300;
export const SURFACES_MAX = 100;
export const SYMBOLES_MAX = 300;
export const FLECHES_MAX = 100;
export const SVG_SYMBOLE_MAX = 50_000;

// ---------------------------------------------------------------------------------------------------------------
// Validation (document, delta : jamais cru sur parole)

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const estP2 = (v: unknown): v is P2 => objet(v) && fini(v["x"]) && fini(v["y"]);
const estVec3 = (v: unknown): v is Vec3 => objet(v) && fini(v["x"]) && fini(v["y"]) && fini(v["z"]);
const texte = (v: unknown, max: number, vide = false): v is string => typeof v === "string" && v.length <= max && (vide || v.trim() !== "");
const idLocal = (v: unknown): v is string => typeof v === "string" && /^[a-z]\d{1,6}$/.test(v);
const uniques = (l: readonly { readonly id: string }[]): boolean => new Set(l.map((x) => x.id)).size === l.length;

export function estPointsCoordonnes(v: unknown): v is readonly PointCoordonne[] {
  return Array.isArray(v) && v.length > 0 && v.length <= POINTS_MAX && v.every((x) => objet(x) && Number.isInteger(x["numero"]) && (x["numero"] as number) >= 1 && estVec3(x["p"]) && (x["sommet"] === undefined || (typeof x["sommet"] === "string" && /^s[0-9]{1,15}$/.test(x["sommet"])))) && new Set(v.map((x) => (x as PointCoordonne).numero)).size === v.length;
}
export function estTableauPoints(v: unknown): v is TableauPoints {
  return objet(v) && fini(v["x"]) && fini(v["y"]) && (v["systeme"] === "local" || v["systeme"] === "projete");
}
export function estNoteProjet(id: string, v: unknown): v is NoteProjet {
  return objet(v) && v["id"] === id && texte(v["code"], 16) && texte(v["texte"], 400) && texte(v["lot"], 60) && (v["article"] === undefined || texte(v["article"], 120)) && (v["materiau"] === undefined || texte(v["materiau"], 64)) && (v["typeMur"] === undefined || texte(v["typeMur"], 64));
}
export function estNotesProjet(v: unknown): v is Readonly<Record<Id, NoteProjet>> {
  if (!objet(v)) return false;
  const l = Object.entries(v);
  return l.length <= NOTES_MAX && l.every(([k, x]) => estNoteProjet(k, x)) && new Set(l.map(([, x]) => (x as NoteProjet).code)).size === l.length;
}
export function estNotesPosees(v: unknown): v is readonly NotePosee[] {
  return Array.isArray(v) && v.length > 0 && v.length <= NOTES_POSEES_MAX && v.every((x) => objet(x) && idLocal(x["id"]) && texte(x["note"], 64) && estVec3(x["p"]) && estP2(x["decalage"])) && uniques(v as NotePosee[]);
}
export function estSurfacesFenetre(v: unknown): v is readonly SurfaceFenetre[] {
  return Array.isArray(v) && v.length > 0 && v.length <= SURFACES_MAX && v.every((x) => objet(x) && idLocal(x["id"]) && Array.isArray(x["contour"]) && x["contour"].length >= 3 && x["contour"].length <= 2000 && x["contour"].every(estP2) && (x["motif"] === undefined || texte(x["motif"], 64)) && texte(x["legende"], 120, true)) && uniques(v as SurfaceFenetre[]);
}
function estAncrageSymboleDetail(v: unknown): v is AncrageSymboleDetail {
  return objet(v) && typeof v["fenetre"] === "string" && /^v[0-9]{1,15}$/.test(v["fenetre"]) &&
    estP2(v["point"]) && (v["orphelin"] === undefined || v["orphelin"] === true);
}
export function estSymbolesPoses(v: unknown): v is readonly SymbolePose[] {
  return Array.isArray(v) && v.length > 0 && v.length <= SYMBOLES_MAX && v.every((x) => objet(x) && idLocal(x["id"]) && texte(x["nom"], 80) && fini(x["x"]) && fini(x["y"]) && fini(x["rotation"]) && fini(x["taille"]) && (x["taille"] as number) > 0 && (x["fenetre"] === undefined || texte(x["fenetre"], 16)) &&
    (x["ancrageDetail"] === undefined || (estAncrageSymboleDetail(x["ancrageDetail"]) &&
      (x["fenetre"] === undefined || x["fenetre"] === x["ancrageDetail"].fenetre)))) && uniques(v as SymbolePose[]);
}
export function estFleches(v: unknown): v is readonly FlechePrincipe[] {
  return Array.isArray(v) && v.length > 0 && v.length <= FLECHES_MAX && v.every((x) => objet(x) && idLocal(x["id"]) && Array.isArray(x["points"]) && x["points"].length >= 2 && x["points"].length <= 200 && x["points"].every(estP2)) && uniques(v as FlechePrincipe[]);
}
/** Symboles déclarés par un gabarit : nom unique, SVG, taille positive (mm, ou m si `reel`). */
export function estSymbolesGabarit(v: unknown): v is readonly SymboleGabarit[] {
  return Array.isArray(v) && v.length <= 500 && v.every((x) => objet(x) && texte(x["nom"], 80) && texte(x["svg"], SVG_SYMBOLE_MAX) && fini(x["taille"]) && (x["taille"] as number) > 0 && (x["reel"] === undefined || x["reel"] === true) && (x["categorie"] === undefined || x["categorie"] === "detail-type")) && new Set(v.map((x) => (x as SymboleGabarit).nom)).size === v.length;
}

// ---------------------------------------------------------------------------------------------------------------
// Points coordonnés (212)

/** Numéro suivant des points de la feuille (P1, P2… uniques sur toute la feuille). */
export function numeroPointSuivant(f: Feuille): number {
  return Math.max(0, ...f.fenetres.flatMap((w) => (w.pointsCoordonnes ?? []).map((p) => p.numero))) + 1;
}

/** Point de base déclaré du projet, ou null. */
export function pointDeBaseDe(m: Modele): PointDeBase | null {
  return m.annotations?.reglages?.pointDeBase ?? null;
}

/** Altitude de référence (±0,00) déclarée à l'Emplacement, ou null (H non évaluée). */
function referenceAltitude(m: Modele): number | null {
  const a = m.annotations?.reglages?.emplacement?.altitude;
  return typeof a === "number" && Number.isFinite(a) ? a : null;
}

const fixe = (v: number, sep: "." | ","): string => v.toFixed(3).replace(".", sep);

/** Ne jamais substituer l'ancienne position à un sommet lié devenu introuvable. */
export function positionPointCoordonne(m: Modele, pt: PointCoordonne): Vec3 | null {
  return pt.sommet === undefined ? pt.p : m.racine.sommets[pt.sommet]?.position ?? null;
}

/**
 * Lignes du tableau des points (numéro, X, Y, Z) dans le système demandé : local (coordonnées du dessin) ou projeté
 * (E, N du point de base, H depuis l'altitude de référence, sinon « non évaluée »). Projeté sans point de base : null.
 */
export function lignesPoints(m: Modele, f: Feuille, systeme: "local" | "projete", sep: "." | ",", l: LibellesD4c = LIBELLES_D4C): { readonly entete: readonly [string, string, string, string]; readonly origine: string; readonly lignes: readonly (readonly [string, string, string, string])[] } | null {
  const pb = pointDeBaseDe(m);
  if (systeme === "projete" && !pb) return null;
  const points = f.fenetres.flatMap((w) => w.pointsCoordonnes ?? []).sort((a, b) => a.numero - b.numero);
  const ref = referenceAltitude(m);
  const lignes = points.map((pt) => {
    const p = positionPointCoordonne(m, pt);
    if (!p) return [`P${pt.numero}`, l.nonEvaluee, l.nonEvaluee, l.nonEvaluee] as const;
    if (systeme === "local") return [`P${pt.numero}`, fixe(p.x, sep), fixe(p.y, sep), fixe(p.z, sep)] as const;
    const c = versProjete(pb!, p, ref);
    return [`P${pt.numero}`, fixe(c.e, sep), fixe(c.n, sep), c.h === null ? l.nonEvaluee : fixe(c.h, sep)] as const;
  });
  const origine = systeme === "local" ? l.local : l.projete.replace("{systeme}", pb!.systeme + (pb!.systemeVertical ? ` / ${pb!.systemeVertical}` : "")).replace("{e}", fixe(pb!.e, sep)).replace("{n}", fixe(pb!.n, sep));
  return { entete: systeme === "local" ? ["N°", "X", "Y", "Z"] : ["N°", "E", "N", "H"], origine, lignes };
}

/** CSV des points (séparateur « ; »), avec le système et l'origine en tête ; null si projeté sans point de base. */
export function csvPoints(m: Modele, f: Feuille, systeme: "local" | "projete", sep: "." | ",", l: LibellesD4c = LIBELLES_D4C): string | null {
  const t = lignesPoints(m, f, systeme, sep, l);
  if (!t) return null;
  const echap = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [`# ${t.origine}`, t.entete.join(";"), ...t.lignes.map((x) => x.map(echap).join(";"))].join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------------------------
// Notes repérées (R-003)

/** Note proposée d'office pour un objet : celle liée à sa matière, sinon à son type de mur ; null sinon. */
export function noteProposee(m: Modele, occurrence: Id): NoteProjet | null {
  const notes = Object.values(m.annotations?.notes ?? {});
  const occ = m.racine.occurrences[occurrence];
  if (!occ) return null;
  const mat = occ.materiau;
  if (mat) {
    const n = notes.find((x) => x.materiau === mat);
    if (n) return n;
  }
  const mur = Object.values(m.annotations?.murs ?? {}).find((w) => w.occurrence === occurrence);
  const type = mur?.type;
  return type ? (notes.find((x) => x.typeMur === type) ?? null) : null;
}

/** Légende d'une feuille : notes présentes (une fois), triées par lot puis par code ; « article non lié » sans article. */
export function legendeNotes(m: Modele, f: Feuille, l: LibellesD4c = LIBELLES_D4C): { readonly lot: string; readonly notes: readonly { readonly code: string; readonly texte: string; readonly article: string }[] }[] {
  const ids = new Set(f.fenetres.flatMap((w) => (w.notes ?? []).map((n) => n.note)));
  const notes = [...ids].map((id) => m.annotations?.notes?.[id]).filter((n): n is NoteProjet => !!n);
  const lots = [...new Set(notes.map((n) => n.lot))].sort((a, b) => a.localeCompare(b, "fr"));
  return lots.map((lot) => ({
    lot,
    notes: notes
      .filter((n) => n.lot === lot)
      .sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }))
      .map((n) => ({ code: n.code, texte: n.texte, article: n.article ?? l.articleNonLie })),
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Surfaces (100)

/** Aire (m²) d'un contour fermé (formule du lacet), toujours positive. */
export function aireSurfaceFenetre(c: readonly P2[]): number {
  let s = 0;
  for (let i = 0; i < c.length; i++) {
    const a = c[i]!;
    const b = c[(i + 1) % c.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

// ---------------------------------------------------------------------------------------------------------------
// Carroyage (110) et tracés de la fenêtre

/** Pas du carroyage (m) selon l'échelle de la vue : 10 m jusqu'au 1:200, 50 m jusqu'au 1:1000, 100 m au-delà. */
export function pasCarroyage(echelle: number): number {
  return echelle <= 200 ? 10 : echelle <= 1000 ? 50 : 100;
}

const groupes = (v: number): string => {
  const s = String(Math.round(Math.abs(v))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return v < 0 ? `−${s}` : s;
};

/** Contexte des tracés D4c d'une fenêtre (repère de la vue, m). */
export interface ContexteReperage {
  readonly m: Modele;
  readonly w: FenetreVue;
  readonly pr: (p: Vec3) => P2;
  readonly cadre: { readonly min: P2; readonly max: P2 } | null;
  readonly enPlan: boolean;
}

/**
 * Tracés D4c d'une fenêtre, ajoutés aux annotations de la vue : points coordonnés (croix et numéro), notes posées (bulle,
 * code, ligne de rappel), surfaces (poché avec motif, légende et aire), carroyage des vues en plan.
 */
export function reperageDeVue(x: ContexteReperage, out: AnnotationsVue, mm: number, sep: "." | ","): void {
  const { m, w } = x;
  for (const pt of w.pointsCoordonnes ?? []) {
    const p = positionPointCoordonne(m, pt);
    if (!p) continue;
    const q = x.pr(p);
    const r = 1.2 * mm;
    out.traits.push({ a: { x: q.x - r, y: q.y - r }, b: { x: q.x + r, y: q.y + r } }, { a: { x: q.x - r, y: q.y + r }, b: { x: q.x + r, y: q.y - r } });
    out.textes.push({ p: { x: q.x + 1.8 * mm, y: q.y + 1.8 * mm }, cle: `P${pt.numero}`, taille: 0.9 });
  }
  for (const np of w.notes ?? []) {
    const note = m.annotations?.notes?.[np.note];
    if (!note) continue;
    const a = x.pr(np.p);
    const c = { x: a.x + np.decalage.x * mm, y: a.y - np.decalage.y * mm };
    const R = 3 * mm;
    const d = Math.hypot(c.x - a.x, c.y - a.y);
    if (d > R) out.traits.push({ a, b: { x: c.x - ((c.x - a.x) / d) * R, y: c.y - ((c.y - a.y) / d) * R } });
    out.cercles.push({ c, r: R });
    out.textes.push({ p: { x: c.x, y: c.y - 0.9 * mm }, cle: note.code, ancre: "milieu", taille: 0.9 });
  }
  for (const s of w.surfaces ?? []) {
    out.poches.push({ boucle: s.contour, ...(s.motif ? { motif: s.motif } : {}) });
    const g = s.contour.reduce((acc, p) => ({ x: acc.x + p.x / s.contour.length, y: acc.y + p.y / s.contour.length }), { x: 0, y: 0 });
    out.textes.push({ p: g, cle: "aire", valeurs: { legende: s.legende, aire: aireSurfaceFenetre(s.contour).toFixed(2).replace(".", sep) }, ancre: "milieu" });
  }
  if (w.carroyage && x.enPlan && x.cadre) carroyage(x, out, mm);
}

function carroyage(x: ContexteReperage, out: AnnotationsVue, mm: number): void {
  const c = x.cadre!;
  const pb = pointDeBaseDe(x.m);
  if (!pb) {
    out.textes.push({ p: { x: c.min.x, y: c.max.y + 2 * mm }, cle: "systemeNonDeclare", taille: 0.9 });
    return;
  }
  // Vue en plan : projection affine du plan horizontal ; on inverse ses deux axes pour lire E, N aux coins du cadre.
  const o = x.pr({ x: 0, y: 0, z: 0 });
  const ux = x.pr({ x: 1, y: 0, z: 0 });
  const uy = x.pr({ x: 0, y: 1, z: 0 });
  const a = { x: ux.x - o.x, y: ux.y - o.y };
  const b = { x: uy.x - o.x, y: uy.y - o.y };
  const det = a.x * b.y - a.y * b.x;
  if (Math.abs(det) < 1e-9) return;
  const versModele = (p: P2): Vec3 => {
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    return { x: (dx * b.y - dy * b.x) / det, y: (a.x * dy - a.y * dx) / det, z: 0 };
  };
  const coins = [c.min, { x: c.max.x, y: c.min.y }, c.max, { x: c.min.x, y: c.max.y }].map((p) => versProjete(pb, versModele(p), null));
  const pas = pasCarroyage(x.w.echelle);
  const e0 = Math.ceil(Math.min(...coins.map((q) => q.e)) / pas) * pas;
  const e1 = Math.max(...coins.map((q) => q.e));
  const n0 = Math.ceil(Math.min(...coins.map((q) => q.n)) / pas) * pas;
  const n1 = Math.max(...coins.map((q) => q.n));
  if ((e1 - e0) / pas > 60 || (n1 - n0) / pas > 60) return;
  // Point du dessin d'un point projeté (E, N) : inverse de `versProjete` sur le plan horizontal.
  const rad = (pb.rotation * Math.PI) / 180;
  const est = { x: Math.cos(rad), y: -Math.sin(rad) };
  const nord = { x: Math.sin(rad), y: Math.cos(rad) };
  const versVue = (e: number, n: number): P2 => {
    const de = e - pb.e;
    const dn = n - pb.n;
    return x.pr({ x: est.x * de + nord.x * dn, y: est.y * de + nord.y * dn, z: 0 });
  };
  const dans = (p: P2) => p.x >= c.min.x - 1e-9 && p.x <= c.max.x + 1e-9 && p.y >= c.min.y - 1e-9 && p.y <= c.max.y + 1e-9;
  const r = 2 * mm;
  for (let e = e0; e <= e1 + 1e-9; e += pas)
    for (let n = n0; n <= n1 + 1e-9; n += pas) {
      const p = versVue(e, n);
      if (!dans(p)) continue;
      out.traits.push({ a: { x: p.x - r, y: p.y }, b: { x: p.x + r, y: p.y } }, { a: { x: p.x, y: p.y - r }, b: { x: p.x, y: p.y + r } });
    }
  // Valeurs en bordure : E sous le dessin, N à gauche (sur les croisillons du bord).
  for (let e = e0; e <= e1 + 1e-9; e += pas) {
    const p = versVue(e, n0);
    if (p.x >= c.min.x && p.x <= c.max.x) out.textes.push({ p: { x: p.x, y: c.min.y - 3 * mm }, cle: `E ${groupes(e)}`, ancre: "milieu", taille: 0.8 });
  }
  for (let n = n0; n <= n1 + 1e-9; n += pas) {
    const p = versVue(e0, n);
    if (p.y >= c.min.y && p.y <= c.max.y) out.textes.push({ p: { x: c.min.x - 12 * mm, y: p.y }, cle: `N ${groupes(n)}`, taille: 0.8 });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Symboles 2D (159) : sous-ensemble SVG lu en traits

/** Traits d'un symbole SVG (line, polyline, polygon, rect, circle, path M/L/H/V/Z), dans sa boîte ramenée à 1 × 1 centrée. */
export function traitsSymbole(svg: string): { readonly traits: readonly (readonly [P2, P2])[]; readonly ignores: number } {
  const segs: [P2, P2][] = [];
  let ignores = 0;
  const attr = (el: string, n: string): number | null => {
    const r = new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`).exec(el);
    const v = r ? Number(r[1]) : NaN;
    return Number.isFinite(v) ? v : null;
  };
  const attrTexte = (el: string, n: string): string | null => new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`).exec(el)?.[1] ?? null;
  const nombres = (s: string): number[] => (s.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
  const poly = (pts: number[], fermee: boolean) => {
    const p: P2[] = [];
    for (let i = 0; i + 1 < pts.length; i += 2) p.push({ x: pts[i]!, y: pts[i + 1]! });
    for (let i = 1; i < p.length; i++) segs.push([p[i - 1]!, p[i]!]);
    if (fermee && p.length > 2) segs.push([p[p.length - 1]!, p[0]!]);
  };
  for (const [el, tag] of Array.from(svg.matchAll(/<([a-zA-Z]+)\b[^>]*>/g), (x) => [x[0], x[1]!.toLowerCase()] as const)) {
    if (tag === "svg" || tag === "g" || tag === "title" || tag === "desc") continue;
    if (tag === "line") {
      const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((n) => attr(el, n) ?? 0);
      segs.push([{ x: x1!, y: y1! }, { x: x2!, y: y2! }]);
    } else if (tag === "polyline" || tag === "polygon") poly(nombres(attrTexte(el, "points") ?? ""), tag === "polygon");
    else if (tag === "rect") {
      const xx = attr(el, "x") ?? 0;
      const yy = attr(el, "y") ?? 0;
      const l = attr(el, "width") ?? 0;
      const h = attr(el, "height") ?? 0;
      poly([xx, yy, xx + l, yy, xx + l, yy + h, xx, yy + h], true);
    } else if (tag === "circle") {
      const cx = attr(el, "cx") ?? 0;
      const cy = attr(el, "cy") ?? 0;
      const r = attr(el, "r") ?? 0;
      const pts: number[] = [];
      for (let k = 0; k < 24; k++) pts.push(cx + r * Math.cos((k / 24) * 2 * Math.PI), cy + r * Math.sin((k / 24) * 2 * Math.PI));
      poly(pts, true);
    } else if (tag === "path") {
      const d = attrTexte(el, "d") ?? "";
      let cur: P2 = { x: 0, y: 0 };
      let debut: P2 = cur;
      let ok = true;
      for (const [, cmd, args] of d.matchAll(/([MLHVZCSQTAmlhvzcsqta])([^MLHVZCSQTAmlhvzcsqta]*)/g)) {
        if (!ok) break;
        const n = nombres(args!);
        const rel = cmd === cmd!.toLowerCase();
        const C = cmd!.toUpperCase();
        if (C === "Z") {
          segs.push([cur, debut]);
          cur = debut;
        } else if (C === "M" || C === "L") {
          for (let i = 0; i + 1 < n.length; i += 2) {
            const p = rel ? { x: cur.x + n[i]!, y: cur.y + n[i + 1]! } : { x: n[i]!, y: n[i + 1]! };
            if (C === "M" && i === 0) debut = p;
            else segs.push([cur, p]);
            cur = p;
          }
        } else if (C === "H" || C === "V") {
          for (const v of n) {
            const p = C === "H" ? { x: rel ? cur.x + v : v, y: cur.y } : { x: cur.x, y: rel ? cur.y + v : v };
            segs.push([cur, p]);
            cur = p;
          }
        } else ok = false;
      }
      if (!ok) ignores++;
    } else ignores++;
  }
  if (!segs.length) return { traits: [], ignores };
  const xs = segs.flatMap(([a, b]) => [a.x, b.x]);
  const ys = segs.flatMap(([a, b]) => [a.y, b.y]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const t = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
  const cx = (Math.max(...xs) + minX) / 2;
  const cy = (Math.max(...ys) + minY) / 2;
  return { traits: segs.map(([a, b]) => [{ x: (a.x - cx) / t, y: (a.y - cy) / t }, { x: (b.x - cx) / t, y: (b.y - cy) / t }] as const), ignores };
}

/** Taille papier (mm) d'un symbole posé : mm papier, ou mètres réels ramenés à l'échelle de sa fenêtre. */
export function taillePapierSymbole(f: Feuille, s: SymbolePose): number {
  if (!s.fenetre) return s.taille;
  const w = f.fenetres.find((x) => x.id === s.fenetre);
  return w ? (s.taille * 1000) / w.echelle : s.taille;
}
