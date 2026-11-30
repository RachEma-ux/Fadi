/**
 * (C2, volet D, D4b) Annotations dérivées d'une vue de feuille (point 70 : D7-F11-047, -195, -190, -197) : repères des
 * coupes, étiquettes de baies, escaliers en plan et files de trame. Tout est lu dans le modèle et dans les feuilles ;
 * rien n'est écrit dans le modèle 3D, et rien n'est inventé : un repère de menuiserie absent s'écrit « ? ».
 * Pur : ni DOM ni React. Les tracés sont rendus dans le repère de la vue (m), comme l'habillage des vues D3d.
 */
import type { AlignementTexte, BaieMur, FenetreVue, Guide, Mur, PoliceTexte, StyleTexte } from "./annotations.js";
import { HAUTEURS_ISO_3098 } from "./echelles.js";
import { reperageDeVue } from "./reperage-feuille.js";
import { traceBaie } from "./baies.js";
import { calculEscalier } from "./escaliers.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";
import type { P2 } from "./plan-vectoriel.js";
import { type CoupeVue, hauteurCoupe, vueDeCoupe } from "./vues-derivees.js";
import { type Vec3, cross, dot, normalize } from "./vecteur.js";

/** Trait d'annotation dans le repère de la vue (m) ; `tirets` en mm papier (trait, blanc, …). */
export interface TraitAnnotation {
  readonly a: P2;
  readonly b: P2;
  readonly epais?: boolean;
  readonly tirets?: readonly number[];
}
/** Texte d'annotation : `cle` est une clé de libellé (`LIBELLES_D4B`) ou le texte lui-même. */
export interface TexteAnnotationVue {
  readonly p: P2;
  readonly cle: string;
  readonly valeurs?: Readonly<Record<string, string>>;
  readonly ancre?: "milieu";
  /** Taille relative à la taille des cotes (1 = même taille). */
  readonly taille?: number;
}
export interface AnnotationsVue {
  readonly traits: TraitAnnotation[];
  readonly textes: TexteAnnotationVue[];
  readonly cercles: { readonly c: P2; readonly r: number }[];
  /** Flèche de montée de chaque escalier (bout de la flèche, repère de la vue) : on la touche pour inverser le sens. */
  readonly escaliers: { readonly id: Id; readonly p: P2; readonly inverse: boolean }[];
  /** (C2, D4c) Surfaces pochées de la fenêtre (contour, motif du document). */
  readonly poches: { readonly boucle: readonly P2[]; readonly motif?: Id }[];
}

/** Libellés des annotations D4b (français, langue source). */
export const LIBELLES_D4B = {
  baie: "{repere} · {l}×{h}",
  allege: "allège {a}",
  sansRepere: "?",
};

/** Trait mixte (axe) et tirets, en mm papier. */
const TIRETS_AXE = [6, 1.5, 1, 1.5] as const;
const TIRETS_HAUT = [2, 1.2] as const;
/** Constantes de dessin en mm papier : rayon des bulles, débord des lignes hors du dessin, écart des étiquettes. */
const BULLE = 3;
const BULLE_FILE = 2.5;
const DEBORD = 6;
const ECART_ETIQUETTE = 3;

/** Réglages d'une fenêtre lus ici (les champs sont validés par `estFenetre`). */
export type ReglagesAnnotations = Pick<FenetreVue, "reperesCoupe" | "etiquettesBaies" | "escaliersPlan" | "escaliersInverses" | "filesTrame">;

export function estEscaliersInverses(v: unknown): v is readonly Id[] {
  return Array.isArray(v) && v.length <= 500 && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= 64) && new Set(v).size === v.length;
}

/** Lettre d'un rang (0 = A … 25 = Z, puis AA, AB …). */
export function lettreRang(i: number): string {
  let s = "";
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/**
 * Repère de chaque fenêtre de coupe du jeu : lettre dans l'ordre des feuilles puis des fenêtres, et numéro de la feuille
 * qui la porte. Une fenêtre de coupe retirée libère sa lettre (les repères sont dérivés, jamais enregistrés).
 */
export function reperesDesCoupes(m: Modele): Map<string, { readonly lettre: string; readonly feuille: string; readonly coupe: CoupeVue }> {
  const r = new Map<string, { lettre: string; feuille: string; coupe: CoupeVue }>();
  // Clé « feuille/fenêtre » : les identifiants de fenêtre se répètent d'une feuille à l'autre (v1 sur A01 et sur A02).
  for (const [idF, f] of Object.entries(m.annotations?.feuilles ?? {}))
    for (const w of f.fenetres) if (w.nature === "coupe" && w.coupeVue) r.set(`${idF}/${w.id}`, { lettre: lettreRang(r.size), feuille: f.numero, coupe: w.coupeVue });
  return r;
}

/** Morceau d'une droite (point, direction) dans un rectangle, ou null (Liang-Barsky). */
function droiteDansCadre(o: P2, d: P2, c: { readonly min: P2; readonly max: P2 }): [P2, P2] | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (const [p, q] of [[-d.x, o.x - c.min.x], [d.x, c.max.x - o.x], [-d.y, o.y - c.min.y], [d.y, c.max.y - o.y]] as const) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  if (!(t1 - t0 > 1e-9)) return null;
  return [{ x: o.x + d.x * t0, y: o.y + d.y * t0 }, { x: o.x + d.x * t1, y: o.y + d.y * t1 }];
}

const unite = (v: P2): P2 => {
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
};

/** Flèche (tige et deux branches) de `a` vers `b`, en mètres de la vue ; `pointe` = longueur des branches. */
function fleche(a: P2, b: P2, pointe: number): TraitAnnotation[] {
  const u = unite({ x: b.x - a.x, y: b.y - a.y });
  const n = { x: -u.y, y: u.x };
  const base = { x: b.x - u.x * pointe, y: b.y - u.y * pointe };
  return [
    { a, b },
    { a: b, b: { x: base.x + n.x * pointe * 0.45, y: base.y + n.y * pointe * 0.45 } },
    { a: b, b: { x: base.x - n.x * pointe * 0.45, y: base.y - n.y * pointe * 0.45 } },
  ];
}

export interface ContexteAnnotations {
  readonly m: Modele;
  readonly w: FenetreVue;
  /** Projection d'un point du modèle dans le repère de la vue (linéaire). */
  readonly pr: (p: Vec3) => P2;
  /** Étendue du dessin (m, repère de la vue) ; null = vue vide. */
  readonly cadre: { readonly min: P2; readonly max: P2 } | null;
  /** Vue en plan (dessus ou plan d'étage) ; sinon coupe (`coupe`) ou autre vue (rien). */
  readonly enPlan: boolean;
  readonly coupe: CoupeVue | null;
  readonly sep: "." | ",";
}

/** Direction du modèle vue sur le papier : la projection est affine, la direction est la différence de deux points. */
function sensDansVue(x: ContexteAnnotations, d: Vec3): P2 {
  const a = x.pr({ x: 0, y: 0, z: 0 });
  const b = x.pr(d);
  return unite({ x: b.x - a.x, y: b.y - a.y });
}

/** Annotations dérivées d'une vue selon ses réglages. Vide si rien n'est demandé. */
export function annotationsDeVue(x: ContexteAnnotations): AnnotationsVue {
  const out: AnnotationsVue = { traits: [], textes: [], cercles: [], escaliers: [], poches: [] };
  const { w } = x;
  const mm = w.echelle / 1000;
  if (x.enPlan && w.reperesCoupe !== false) reperesCoupe(x, out, mm);
  if (x.enPlan && w.etiquettesBaies) etiquettesBaies(x, out, mm);
  if (x.enPlan && w.escaliersPlan) escaliersEnPlan(x, out, mm);
  if (w.filesTrame && (x.enPlan || x.coupe)) filesDeTrame(x, out, mm);
  reperageDeVue(x, out, mm, x.sep);
  return out;
}

// ————————————————————————————————————————————————————————————— Repères de coupe (047)

function reperesCoupe(x: ContexteAnnotations, out: AnnotationsVue, mm: number): void {
  if (!x.cadre) return;
  const c = { min: { x: x.cadre.min.x - DEBORD * mm, y: x.cadre.min.y - DEBORD * mm }, max: { x: x.cadre.max.x + DEBORD * mm, y: x.cadre.max.y + DEBORD * mm } };
  const z: Vec3 = { x: 0, y: 0, z: 1 };
  for (const [, r] of reperesDesCoupes(x.m)) {
    const vue = vueDeCoupe(x.m, r.coupe);
    if (!vue) continue;
    const plans = r.coupe.plans.map((id) => x.m.annotations?.plansDeCoupe[id]).filter((p) => !!p);
    const morceaux: [P2, P2][] = [];
    for (const p of plans) {
      // Seuls les plans verticaux se lisent en plan : leur trace est une droite.
      if (Math.abs(p.normale.z) > 0.1) continue;
      const d = normalize(cross(p.normale, z));
      const o2 = x.pr(p.origine);
      const d2 = sensDansVue(x, d);
      const s = droiteDansCadre(o2, d2, c);
      if (s) morceaux.push(s);
    }
    if (!morceaux.length) continue;
    for (const [a, b] of morceaux) out.traits.push({ a, b, tirets: TIRETS_AXE });
    // Bouts épais, bulles et flèches du sens de vue aux deux extrémités de la coupe.
    const regard = sensDansVue(x, vue.direction);
    const bouts: [P2, P2][] = [[morceaux[0]![0], morceaux[0]![1]], [morceaux[morceaux.length - 1]![1], morceaux[morceaux.length - 1]![0]]];
    for (const [bout, vers] of bouts) {
      const u = unite({ x: bout.x - vers.x, y: bout.y - vers.y });
      out.traits.push({ a: bout, b: { x: bout.x - u.x * 5 * mm, y: bout.y - u.y * 5 * mm }, epais: true });
      const centre = { x: bout.x + u.x * BULLE * mm, y: bout.y + u.y * BULLE * mm };
      out.cercles.push({ c: centre, r: BULLE * mm });
      out.traits.push({ a: { x: centre.x - BULLE * mm, y: centre.y }, b: { x: centre.x + BULLE * mm, y: centre.y } });
      out.textes.push({ p: { x: centre.x, y: centre.y + 0.9 * mm }, cle: r.lettre, ancre: "milieu", taille: 1 });
      out.textes.push({ p: { x: centre.x, y: centre.y - 2.2 * mm }, cle: r.feuille, ancre: "milieu", taille: 0.7 });
      const depart = { x: centre.x + regard.x * BULLE * mm, y: centre.y + regard.y * BULLE * mm };
      out.traits.push(...fleche(depart, { x: depart.x + regard.x * 4 * mm, y: depart.y + regard.y * 4 * mm }, 1.5 * mm));
    }
  }
}

// ————————————————————————————————————————————————————————————— Étiquettes de baies (195)

const cm = (v: number) => String(Math.round(v * 100));

function etiquettesBaies(x: ContexteAnnotations, out: AnnotationsVue, mm: number): void {
  const etage = x.w.nature === "plan-etage" && x.w.etage ? x.w.etage : null;
  const niveau = etage ? x.m.annotations?.niveaux?.[etage.niveau] : undefined;
  for (const mur of Object.values(x.m.annotations?.murs ?? {}) as Mur[])
    for (const b of (mur.baies ?? []) as BaieMur[]) {
      const t = traceBaie(x.m, mur, b);
      if (!t) continue;
      const base = t.trou[0]!.z - b.allege;
      // Plan d'étage : seules les baies des murs posés sur ce niveau (à 5 cm près).
      if (niveau && etage && (base < niveau.altitude - 0.05 || base > niveau.altitude + hauteurCoupe(x.m, etage))) continue;
      const q = t.trou.map((p) => x.pr(p));
      const centre = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
      // Côté opposé au battant (le trou va de la face g à la face d) : l'étiquette ne couvre pas l'arc.
      const normale = unite({ x: q[3]!.x - q[0]!.x, y: q[3]!.y - q[0]!.y });
      const signe = b.genre === "ouverture" ? 1 : b.cote === "gauche" ? 1 : -1;
      const demi = Math.hypot(q[3]!.x - q[0]!.x, q[3]!.y - q[0]!.y) / 2;
      const p = { x: centre.x + normale.x * signe * (demi + ECART_ETIQUETTE * mm), y: centre.y + normale.y * signe * (demi + ECART_ETIQUETTE * mm) };
      const repere = b.repere?.trim() || LIBELLES_D4B.sansRepere;
      out.textes.push({ p, cle: "baie", valeurs: { repere, l: cm(b.largeur), h: cm(b.hauteur) }, ancre: "milieu", taille: 0.8 });
      if (b.allege > 1e-9) out.textes.push({ p: { x: p.x, y: p.y - 2.2 * mm }, cle: "allege", valeurs: { a: (Math.round(b.allege * 100) / 100).toFixed(2).replace(".", x.sep) }, ancre: "milieu", taille: 0.7 });
    }
}

// ————————————————————————————————————————————————————————————— Escaliers en plan (190)

function escaliersEnPlan(x: ContexteAnnotations, out: AnnotationsVue, mm: number): void {
  const etage = x.w.nature === "plan-etage" && x.w.etage ? x.w.etage : null;
  const inverses = new Set(x.w.escaliersInverses ?? []);
  for (const e of Object.values(x.m.annotations?.escaliers ?? {})) {
    // Plan d'étage : la volée qui part de ce niveau ; vue de dessus : toutes.
    if (etage && e.depart !== etage.niveau) continue;
    const A = x.pr(e.a);
    const B = x.pr(e.b);
    const L = Math.hypot(B.x - A.x, B.y - A.y);
    if (L < 1e-6) continue;
    const u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
    const n = { x: -u.y, y: u.x };
    const pt = (s: number, o: number): P2 => ({ x: A.x + u.x * s + n.x * o, y: A.y + u.y * s + n.y * o });
    const calc = calculEscalier(x.m, e);
    // Coupe oblique : à la hauteur de coupe du plan d'étage, sur la ligne de foulée ; au-delà, la partie haute en tirets.
    let sc = L;
    if (etage && calc) sc = Math.max(0, Math.min(L, (hauteurCoupe(x.m, etage) / calc.contremarche - 1) * calc.giron));
    const giron = calc ? calc.giron : L / Math.max(1, e.contremarches - 1);
    const morceau = (s0: number, s1: number, o0: number, o1: number) => {
      if (s1 <= sc + 1e-9) out.traits.push({ a: pt(s0, o0), b: pt(s1, o1) });
      else if (s0 >= sc - 1e-9) out.traits.push({ a: pt(s0, o0), b: pt(s1, o1), tirets: TIRETS_HAUT });
      else {
        const k = (sc - s0) / (s1 - s0);
        const m0 = o0 + (o1 - o0) * k;
        out.traits.push({ a: pt(s0, o0), b: pt(sc, m0) }, { a: pt(sc, m0), b: pt(s1, o1), tirets: TIRETS_HAUT });
      }
    };
    const h = e.largeur / 2;
    morceau(0, L, -h, -h);
    morceau(0, L, h, h);
    for (let i = 0; i <= e.contremarches - 1; i++) {
      const s = Math.min(L, i * giron);
      if (s <= sc + 1e-9) out.traits.push({ a: pt(s, -h), b: pt(s, h) });
      else out.traits.push({ a: pt(s, -h), b: pt(s, h), tirets: TIRETS_HAUT });
    }
    if (sc < L - 1e-9) {
      // Coupe oblique : deux traits parallèles en biais, l'écart d'un demi-giron.
      const g = Math.min(giron, 0.3) / 2;
      out.traits.push({ a: pt(sc - g, -h), b: pt(sc + g, h), epais: true });
    }
    // Ligne de foulée, flèche (montée, ou descente si le sens est inversé dans la fenêtre), numéros des marches.
    const inverse = inverses.has(e.id);
    const debut = inverse ? L : 0;
    const fin = inverse ? 0 : Math.min(L, sc < L ? sc : L);
    morceau(Math.min(debut, fin), Math.max(debut, fin), 0, 0);
    if (!inverse && sc < L) out.traits.push({ a: pt(sc, 0), b: pt(L, 0), tirets: TIRETS_HAUT });
    const bout = pt(fin, 0);
    out.traits.push(...fleche(pt(fin + (inverse ? 1 : -1) * Math.min(L / 4, 4 * mm), 0), bout, 1.5 * mm));
    out.cercles.push({ c: pt(debut, 0), r: 0.6 * mm });
    out.textes.push({ p: pt(debut + (inverse ? -1 : 1) * 1.5 * mm, -h + 1.2 * mm), cle: "1", taille: 0.7 });
    out.textes.push({ p: pt(fin + (inverse ? 1 : -1) * 1.5 * mm, -h + 1.2 * mm), cle: String(e.contremarches), taille: 0.7 });
    out.escaliers.push({ id: e.id, p: bout, inverse });
  }
}

// ————————————————————————————————————————————————————————————— Files de trame (197)

/** Nom d'une file de trame : texte court saisi (lettres, chiffres) ; absent = guide sans file. */
export function estNomFile(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.length <= 8;
}

function directionGuide(g: Guide): Vec3 | null {
  if (g.genre === "ligne") return g.direction;
  if (g.genre === "segment") {
    const d = { x: g.fin.x - g.origine.x, y: g.fin.y - g.origine.y, z: g.fin.z - g.origine.z };
    const l = Math.hypot(d.x, d.y, d.z);
    return l > 1e-9 ? { x: d.x / l, y: d.y / l, z: d.z / l } : null;
  }
  return null;
}

/** Files de trame du modèle : guides nommés horizontaux, dans l'ordre des noms. */
export function filesDuModele(m: Modele): { readonly guide: Guide & { readonly nom: string }; readonly direction: Vec3 }[] {
  const r: { guide: Guide & { nom: string }; direction: Vec3 }[] = [];
  for (const g of Object.values(m.annotations?.guides ?? {})) {
    if (g.genre === "point" || !estNomFile(g.nom)) continue;
    const d = directionGuide(g);
    if (!d || Math.abs(d.z) > 0.1) continue;
    r.push({ guide: g as Guide & { nom: string }, direction: d });
  }
  return r.sort((a, b) => a.guide.nom.localeCompare(b.guide.nom, "fr", { numeric: true }));
}

function filesDeTrame(x: ContexteAnnotations, out: AnnotationsVue, mm: number): void {
  if (!x.cadre) return;
  const c = { min: { x: x.cadre.min.x - DEBORD * mm, y: x.cadre.min.y - DEBORD * mm }, max: { x: x.cadre.max.x + DEBORD * mm, y: x.cadre.max.y + DEBORD * mm } };
  const bulle = (centre: P2, nom: string) => {
    out.cercles.push({ c: centre, r: BULLE_FILE * mm });
    out.textes.push({ p: { x: centre.x, y: centre.y - 0.9 * mm }, cle: nom, ancre: "milieu", taille: 0.9 });
  };
  const plan = x.coupe ? x.m.annotations?.plansDeCoupe[x.coupe.plans[0] ?? ""] : undefined;
  for (const { guide, direction } of filesDuModele(x.m)) {
    if (x.enPlan) {
      const o = x.pr(guide.origine);
      const d = sensDansVue(x, direction);
      const s = droiteDansCadre(o, d, c);
      if (!s) continue;
      out.traits.push({ a: s[0], b: s[1], tirets: TIRETS_AXE });
      // Bulle en haut pour une file plutôt verticale sur le papier, à gauche pour une file plutôt horizontale.
      const verticale = Math.abs(d.y) >= Math.abs(d.x);
      const bout = verticale ? (s[0].y > s[1].y ? s[0] : s[1]) : s[0].x < s[1].x ? s[0] : s[1];
      const autre = bout === s[0] ? s[1] : s[0];
      const u = unite({ x: bout.x - autre.x, y: bout.y - autre.y });
      bulle({ x: bout.x + u.x * BULLE_FILE * mm, y: bout.y + u.y * BULLE_FILE * mm }, guide.nom);
    } else if (plan) {
      // Coupe : la file perce le plan de coupe en un point ; une verticale à son abscisse, bulle en haut.
      const den = dot(plan.normale, direction);
      if (Math.abs(den) < 1e-6) continue;
      const t = dot(plan.normale, { x: plan.origine.x - guide.origine.x, y: plan.origine.y - guide.origine.y, z: plan.origine.z - guide.origine.z }) / den;
      const P = { x: guide.origine.x + direction.x * t, y: guide.origine.y + direction.y * t, z: guide.origine.z + direction.z * t };
      if (guide.genre === "segment" && (t < -1e-6 || t > Math.hypot(guide.fin.x - guide.origine.x, guide.fin.y - guide.origine.y, guide.fin.z - guide.origine.z) + 1e-6)) continue;
      const vx = x.pr(P).x;
      if (vx < c.min.x || vx > c.max.x) continue;
      out.traits.push({ a: { x: vx, y: c.min.y }, b: { x: vx, y: c.max.y }, tirets: TIRETS_AXE });
      bulle({ x: vx, y: c.max.y + BULLE_FILE * mm }, guide.nom);
    }
  }
}

/**
 * Nomme un guide (ligne ou segment) comme file de trame, ou retire son nom (texte vide) : un pas. Refusé pour un point de
 * guide, un nom trop long ou déjà porté par une autre file.
 */
export function nommerGuide(m: Modele, id: Id, nom: string): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: "absent" | "genre" | "nom" | "doublon" } {
  const g = m.annotations?.guides[id];
  if (!g) return { ok: false, erreur: "absent" };
  if (g.genre === "point") return { ok: false, erreur: "genre" };
  const n = nom.trim();
  if (n && !estNomFile(n)) return { ok: false, erreur: "nom" };
  if (n && Object.values(m.annotations?.guides ?? {}).some((x) => x.id !== id && x.genre !== "point" && x.nom === n)) return { ok: false, erreur: "doublon" };
  return {
    ok: true,
    modele: modifierAnnotations(m, (a) => {
      const { nom: _n, ...reste } = a.guides[id] as Guide & { nom?: string };
      a.guides[id] = (n ? { ...reste, nom: n } : reste) as Guide;
    }).modele,
  };
}

// ————————————————————————————————————————————————————————————— Police, hauteur, alignement (186)

export const POLICES_TEXTE: readonly PoliceTexte[] = ["sans", "serif", "mono"];
export const ALIGNEMENTS_TEXTE: readonly AlignementTexte[] = ["gauche", "centre", "droite"];
/** Changement de style : une valeur posée, `null` = retour au défaut, absente = inchangée. */
export type ChangementStyle = { readonly [K in keyof StyleTexte]?: NonNullable<StyleTexte[K]> | null };

export function estStyleTexte(v: Record<string, unknown>): boolean {
  return (
    (v["police"] === undefined || POLICES_TEXTE.includes(v["police"] as PoliceTexte)) &&
    (v["hauteurTexte"] === undefined || (typeof v["hauteurTexte"] === "number" && HAUTEURS_ISO_3098.some((h) => Math.abs(h - (v["hauteurTexte"] as number)) < 1e-9))) &&
    (v["alignement"] === undefined || ALIGNEMENTS_TEXTE.includes(v["alignement"] as AlignementTexte))
  );
}

/** Textes et cotes choisis (les autres identifiants sont ignorés). */
function textuels(m: Modele, ids: readonly Id[]): { readonly cotes: Id[]; readonly textes: Id[] } {
  const a = m.annotations;
  return { cotes: ids.filter((id) => !!a?.cotes[id]), textes: ids.filter((id) => !!a?.textes[id]) };
}

/** Valeur commune de chaque champ de style sur la sélection : la valeur, `undefined` (défaut partout) ou « mixte ». */
export function styleCommun(m: Modele, ids: readonly Id[]): { readonly police: PoliceTexte | undefined | "mixte"; readonly hauteurTexte: number | undefined | "mixte"; readonly alignement: AlignementTexte | undefined | "mixte"; readonly nombre: number } {
  const { cotes, textes } = textuels(m, ids);
  const styles: StyleTexte[] = [...cotes.map((id) => m.annotations!.cotes[id]!), ...textes.map((id) => m.annotations!.textes[id]!)];
  const commun = <K extends keyof StyleTexte>(k: K): StyleTexte[K] | undefined | "mixte" => {
    const v = styles.map((s) => s[k]);
    return v.every((x) => x === v[0]) ? v[0] : "mixte";
  };
  return { police: commun("police"), hauteurTexte: commun("hauteurTexte"), alignement: commun("alignement"), nombre: styles.length };
}

/**
 * Applique un changement de style à tous les textes et cotes choisis, en un pas ; le contenu ne change pas. Refusé si
 * rien n'est choisi ou si une valeur sort des listes (polices de l'application, hauteurs ISO 3098, alignements).
 */
export function styliserTextes(m: Modele, ids: readonly Id[], c: ChangementStyle): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: "vide" | "style" } {
  const { cotes, textes } = textuels(m, ids);
  if (!cotes.length && !textes.length) return { ok: false, erreur: "vide" };
  const pose: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (v !== null && v !== undefined) pose[k] = v;
  if (!estStyleTexte(pose)) return { ok: false, erreur: "style" };
  const appliquer = <T extends StyleTexte>(o: T): T => {
    const r: Record<string, unknown> = { ...(o as Record<string, unknown>) };
    for (const [k, v] of Object.entries(c)) {
      if (v === undefined) continue;
      if (v === null) delete r[k];
      else r[k] = v;
    }
    return r as T;
  };
  return {
    ok: true,
    modele: modifierAnnotations(m, (a) => {
      for (const id of cotes) a.cotes[id] = appliquer(a.cotes[id]!);
      for (const id of textes) a.textes[id] = appliquer(a.textes[id]!);
    }).modele,
  };
}
