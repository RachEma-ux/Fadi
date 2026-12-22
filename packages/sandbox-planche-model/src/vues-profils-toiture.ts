/**
 * (C2, volet D, étape D3, lot D3d) Profils en long et en travers (D7-F11-220) et plan de toiture (D7-F11-208). Logique
 * pure, sans DOM. Rien n'est inventé : une altitude vient de l'Emplacement saisi (sinon « non évaluée », cotes
 * relatives) ; une face sans pente lisible n'est pas annotée ; les descentes viennent d'une balise désignée.
 */
import { altitudeLue, type ZeroProjet } from "./altitude-zero.js";
import type { PlanDeCoupe } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { type P2, type PlanProjete, type TraitProjete, coupeFace, projeterPlan } from "./plan-vectoriel.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub } from "./vecteur.js";

/** Habillage d'une vue dérivée, dans le repère de la vue (m) : traits et textes ajoutés au dessin. */
export interface HabillageVue {
  readonly traits: readonly { readonly a: P2; readonly b: P2; readonly epais?: boolean }[];
  readonly textes: readonly { readonly p: P2; readonly cle: string; readonly valeurs?: Readonly<Record<string, string>>; readonly ancre?: "milieu"; /** Écarter le texte du point dans cette direction (repère du dessin), d'un écart fixé sur papier. */ readonly cote?: P2 }[];
  readonly cercles?: readonly { readonly c: P2; readonly r: number }[];
}

// ————————————————————————————————————————————————————————————— Profils

export const PROFIL_ARETES_MAX = 500;
export const STATIONS_TRAVERS_MAX = 50;
export interface ProfilVue {
  /** Arêtes du contexte racine formant une seule chaîne (le chemin). */
  readonly chemin: readonly Id[];
  /** Profils en travers : tous les `pas` mètres, sur `largeur` mètres (centrés sur le chemin). */
  readonly travers?: { readonly pas: number; readonly largeur: number };
  /** Référence altimétrique saisie (libre, par exemple « NF02 ») ; absente = « altitude de l'Emplacement ». */
  readonly reference?: string;
}
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function estProfilVue(v: unknown): v is ProfilVue {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  if (!Object.keys(p).every((k) => ["chemin", "travers", "reference"].includes(k))) return false;
  const c = p["chemin"];
  if (!Array.isArray(c) || c.length < 1 || c.length > PROFIL_ARETES_MAX || !c.every((x) => typeof x === "string") || new Set(c).size !== c.length) return false;
  const t = p["travers"] as Record<string, unknown> | undefined;
  if (t !== undefined && (typeof t !== "object" || !t || Object.keys(t).some((k) => k !== "pas" && k !== "largeur") || !fini(t["pas"]) || !fini(t["largeur"]) || t["pas"] <= 0 || t["pas"] > 1000 || t["largeur"] <= 0 || t["largeur"] > 1000)) return false;
  const r = p["reference"];
  return r === undefined || (typeof r === "string" && r.trim().length > 0 && r.length <= 40);
}

/** Points du chemin dans l'ordre (chaîne ouverte ou fermée), ou null si les arêtes ne forment pas une seule chaîne. */
export function pointsDuChemin(m: Modele, chemin: readonly Id[]): Vec3[] | null {
  const ar = chemin.map((id) => m.racine.aretes[id]);
  if (ar.some((a) => !a)) return null;
  const voisins = new Map<Id, Id[]>();
  for (const a of ar) {
    for (const [u, v] of [[a!.a, a!.b], [a!.b, a!.a]] as const) voisins.set(u, [...(voisins.get(u) ?? []), v]);
  }
  if ([...voisins.values()].some((v) => v.length > 2)) return null;
  const bouts = [...voisins.entries()].filter(([, v]) => v.length === 1).map(([k]) => k);
  if (bouts.length !== 0 && bouts.length !== 2) return null;
  // Départ : le bout le plus à l'ouest puis au sud (ordre stable), sinon un sommet quelconque de la boucle.
  const pos = (id: Id) => m.racine.sommets[id]?.position;
  const depart = bouts.length ? bouts.sort((x, y) => pos(x)!.x - pos(y)!.x || pos(x)!.y - pos(y)!.y)[0]! : ar[0]!.a;
  const ordre: Id[] = [depart];
  let prec: Id | null = null;
  let cour = depart;
  for (;;) {
    const suiv: Id | undefined = (voisins.get(cour) ?? []).find((x) => x !== prec);
    if (suiv === undefined || suiv === depart) {
      if (suiv === depart) ordre.push(depart);
      break;
    }
    ordre.push(suiv);
    prec = cour;
    cour = suiv;
    if (ordre.length > chemin.length + 1) return null;
  }
  if (ordre.length !== chemin.length + 1) return null;
  const pts = ordre.map(pos);
  return pts.some((p) => !p) ? null : (pts as Vec3[]);
}

export function verifierProfil(m: Modele, p: ProfilVue): "chemin" | null {
  const pts = pointsDuChemin(m, p.chemin);
  if (!pts) return "chemin";
  // Un chemin vertical n'a pas de longueur en plan.
  const lplan = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i]!.x, q.y - pts[i]!.y), 0);
  return lplan > 1e-6 ? null : "chemin";
}

/** Ligne du tableau d'un profil : distance cumulée en plan, z relatif, altitude (null = non évaluée). */
export interface LigneProfil {
  readonly point: number;
  readonly distance: number;
  readonly z: number;
  readonly altitude: number | null;
}

/** Plan vertical de coupe passant par le segment (a, b) vu de sa gauche ; demi-largeur le long du segment. */
function planVertical(a: Vec3, b: Vec3, id: string): PlanDeCoupe {
  const d = normalize({ x: b.x - a.x, y: b.y - a.y, z: 0 });
  const n = { x: d.y, y: -d.x, z: 0 };
  return { id, origine: a, normale: n, u: d, w: { x: 0, y: 0, z: 1 }, demiU: 1, demiW: 1, actif: false, inverse: false, nom: id };
}

/** Coupe du modèle par le plan vertical du segment (a, b) : morceaux entre t0 et t1 (m le long du segment) en (t, z). */
function coupeLeLong(faces: readonly { exterieur: readonly Vec3[]; trous: readonly (readonly Vec3[])[] }[], a: Vec3, b: Vec3, t0: number, t1: number): { a: P2; b: P2 }[] {
  const plan = planVertical(a, b, "profil");
  const d = plan.u;
  const out: { a: P2; b: P2 }[] = [];
  for (const f of faces) {
    for (const s of coupeFace([f.exterieur, ...f.trous], plan)) {
      let ta = dot(sub(s.a, a), d);
      let tb = dot(sub(s.b, a), d);
      let za = s.a.z;
      let zb = s.b.z;
      if (Math.max(ta, tb) < t0 - 1e-9 || Math.min(ta, tb) > t1 + 1e-9) continue;
      // Rognage au segment.
      const rogne = (t: number, tx: number, zx: number, ty: number, zy: number) => zx + ((zy - zx) * (t - tx)) / (ty - tx || 1);
      if (ta < t0) { za = rogne(t0, ta, za, tb, zb); ta = t0; }
      if (tb < t0) { zb = rogne(t0, tb, zb, ta, za); tb = t0; }
      if (ta > t1) { za = rogne(t1, ta, za, tb, zb); ta = t1; }
      if (tb > t1) { zb = rogne(t1, tb, zb, ta, za); tb = t1; }
      if (Math.hypot(tb - ta, zb - za) > 1e-9) out.push({ a: { x: ta, y: za }, b: { x: tb, y: zb } });
    }
  }
  return out;
}

/**
 * Profil en long (repère de la vue : x = distance cumulée en plan, y = z) : coupe du modèle le long de chaque segment,
 * chemin en trait de coupe, stations repérées ; profils en travers à la suite, à droite. Tableau des points du chemin.
 */
export function projeterProfil(m: Modele, p: ProfilVue, zero?: ZeroProjet): { readonly plan: PlanProjete; readonly habillage: HabillageVue; readonly tableau: readonly LigneProfil[] } {
  const vide = { plan: { traits: [], poches: [], cadre: null }, habillage: { traits: [], textes: [] }, tableau: [] };
  const pts = pointsDuChemin(m, p.chemin);
  if (!pts || verifierProfil(m, p)) return vide;
  const geo = geometrieVisible(m);
  const faces = geo.faces;
  const altBase = altitudeLue(zero, m.annotations?.reglages?.emplacement?.altitude)?.altitude;
  const traits: TraitProjete[] = [];
  const textes: { p: P2; cle: string; valeurs?: Record<string, string>; ancre?: "milieu" }[] = [];
  const habTraits: { a: P2; b: P2; epais?: boolean }[] = [];
  const tableau: LigneProfil[] = [];
  let s = 0;
  const cumul: number[] = [0];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const lp = Math.hypot(b.x - a.x, b.y - a.y);
    if (lp > 1e-9) {
      // Le paramètre t du plan suit la direction en plan ; distance cumulée = s + t.
      for (const c of coupeLeLong(faces, a, b, 0, lp)) traits.push({ a: { x: s + c.a.x, y: c.a.y }, b: { x: s + c.b.x, y: c.b.y }, classe: "vu" });
      traits.push({ a: { x: s, y: a.z }, b: { x: s + lp, y: b.z }, classe: "coupe" });
    }
    s += lp;
    cumul.push(s);
  }
  pts.forEach((q, i) => tableau.push({ point: i + 1, distance: cumul[i]!, z: q.z, altitude: altBase === undefined ? null : altBase + q.z }));
  const zs = [...traits.flatMap((t) => [t.a.y, t.b.y])];
  const zMin = Math.min(...zs);
  // Stations : repère vertical sous chaque point, numéroté.
  for (const l of tableau) {
    habTraits.push({ a: { x: l.distance, y: zMin - 0.5 }, b: { x: l.distance, y: l.z } });
    textes.push({ p: { x: l.distance, y: zMin - 1 }, cle: "point", valeurs: { n: String(l.point) }, ancre: "milieu" });
  }
  // Profils en travers : plans verticaux perpendiculaires au chemin aux stations, posés à droite du profil en long.
  if (p.travers) {
    const { pas, largeur } = p.travers;
    let x0 = s + Math.max(2, largeur * 0.5);
    const n = Math.min(STATIONS_TRAVERS_MAX, Math.floor(s / pas + 1e-9) + 1);
    for (let k = 0; k < n; k++) {
      const st = k * pas;
      // Point et direction du chemin à la station.
      let j = 0;
      while (j + 1 < cumul.length - 1 && cumul[j + 1]! < st - 1e-9) j++;
      const a = pts[j]!;
      const b = pts[j + 1]!;
      const lp = cumul[j + 1]! - cumul[j]!;
      const t = lp > 1e-9 ? (st - cumul[j]!) / lp : 0;
      const c = add(a, scale(sub(b, a), t));
      const d = normalize({ x: b.x - a.x, y: b.y - a.y, z: 0 });
      const g = { x: -d.y, y: d.x, z: 0 };
      const ga = add(c, scale(g, -largeur / 2));
      const gb = add(c, scale(g, largeur / 2));
      for (const q of coupeLeLong(faces, ga, gb, 0, largeur)) traits.push({ a: { x: x0 + q.a.x, y: q.a.y }, b: { x: x0 + q.b.x, y: q.b.y }, classe: "vu" });
      // Axe du chemin, repère de la station.
      habTraits.push({ a: { x: x0 + largeur / 2, y: zMin - 0.5 }, b: { x: x0 + largeur / 2, y: c.z } });
      textes.push({ p: { x: x0 + largeur / 2, y: zMin - 1 }, cle: "travers", valeurs: { n: String(k + 1), s: String(Math.round(st * 100) / 100) }, ancre: "milieu" });
      x0 += largeur + Math.max(2, largeur * 0.5);
    }
  }
  const tous = [...traits.flatMap((t) => [t.a, t.b]), ...habTraits.flatMap((t) => [t.a, t.b]), ...textes.map((x) => x.p)];
  const cadre = tous.length ? { min: { x: Math.min(...tous.map((q) => q.x)), y: Math.min(...tous.map((q) => q.y)) }, max: { x: Math.max(...tous.map((q) => q.x)), y: Math.max(...tous.map((q) => q.y)) } } : null;
  return { plan: { traits, poches: [], cadre }, habillage: { traits: habTraits, textes }, tableau };
}

// ————————————————————————————————————————————————————————————— Plan de toiture

export type UnitePente = "pourcent" | "degres";
export const UNITES_PENTE: readonly UnitePente[] = ["pourcent", "degres"];
export interface ToitureVue {
  readonly unite: UnitePente;
  /** Balise désignée pour les descentes d'eaux pluviales ; absente = aucune descente dessinée. */
  readonly descentes?: Id;
}
export function estToitureVue(v: unknown): v is ToitureVue {
  if (!v || typeof v !== "object") return false;
  const t = v as Record<string, unknown>;
  return Object.keys(t).every((k) => k === "unite" || k === "descentes") && UNITES_PENTE.includes(t["unite"] as UnitePente) && (t["descentes"] === undefined || typeof t["descentes"] === "string");
}
export function verifierToiture(m: Modele, t: ToitureVue): "balise" | null {
  return t.descentes !== undefined && !m.annotations?.balises[t.descentes] ? "balise" : null;
}

/** Pente lisible : face tournée vers le haut, ni horizontale (< 0,5 %) ni verticale (> 89°). */
const PENTE_MIN = 0.005;
const COS_VERTICAL = Math.cos((89 * Math.PI) / 180);
export type GenreArete = "faitage" | "noue" | "aretier" | "egout";

/** Faces de toit (pente lisible) et classement de leurs arêtes. */
export function analyserToiture(m: Modele): { readonly faces: readonly { readonly id: Id; readonly centre: Vec3; readonly pente: number; readonly descente: P2 }[]; readonly aretes: readonly { readonly genre: GenreArete; readonly a: Vec3; readonly b: Vec3 }[] } {
  const geo = geometrieVisible(m);
  const toits = geo.faces
    .map((f) => ({ f, n: normalize(f.normale) }))
    .filter(({ n }) => n.z > COS_VERTICAL && Math.hypot(n.x, n.y) / n.z >= PENTE_MIN && n.z < 1);
  const faces = toits.map(({ f, n }) => {
    const c = scale(f.exterieur.reduce((s, q) => add(s, q), { x: 0, y: 0, z: 0 }), 1 / f.exterieur.length);
    const h = Math.hypot(n.x, n.y);
    return { id: f.id, centre: c, pente: h / n.z, descente: { x: n.x / h, y: n.y / h } };
  });
  // Arêtes : bords des faces de toit, avec la face voisine éventuelle (même segment).
  const cle = (a: Vec3, b: Vec3) => [a, b].map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`).sort().join("|");
  const bords = new Map<string, { a: Vec3; b: Vec3; faces: { n: Vec3; c: Vec3; toit: boolean }[] }>();
  const ajouter = (f: { exterieur: readonly Vec3[] }, n: Vec3, toit: boolean) => {
    const c = scale(f.exterieur.reduce((s, q) => add(s, q), { x: 0, y: 0, z: 0 }), 1 / f.exterieur.length);
    for (let i = 0; i < f.exterieur.length; i++) {
      const a = f.exterieur[i]!;
      const b = f.exterieur[(i + 1) % f.exterieur.length]!;
      const k = cle(a, b);
      const e = bords.get(k) ?? { a, b, faces: [] };
      e.faces.push({ n, c, toit });
      bords.set(k, e);
    }
  };
  const idsToit = new Set(toits.map((x) => x.f.id));
  for (const f of geo.faces) ajouter(f, normalize(f.normale), idsToit.has(f.id));
  const aretes: { genre: GenreArete; a: Vec3; b: Vec3 }[] = [];
  for (const e of bords.values()) {
    const t = e.faces.filter((x) => x.toit);
    if (!t.length) continue;
    const horizontale = Math.abs(e.a.z - e.b.z) < 1e-6;
    const milieu = scale(add(e.a, e.b), 0.5);
    if (t.length >= 2) {
      // Saillant si le centre de l'autre face est sous le plan de la première.
      const saillant = dot(t[0]!.n, sub(t[1]!.c, milieu)) < 0;
      aretes.push({ genre: horizontale ? (saillant ? "faitage" : "noue") : saillant ? "aretier" : "noue", a: e.a, b: e.b });
    } else if (horizontale && t[0]!.c.z > milieu.z + 1e-6) aretes.push({ genre: "egout", a: e.a, b: e.b });
  }
  return { faces, aretes };
}

/** Plan de toiture : vue de dessus (traits cachés éliminés) annotée de pentes, flèches, arêtes nommées et descentes. */
export function projeterToiture(m: Modele, t: ToitureVue): { readonly plan: PlanProjete; readonly habillage: HabillageVue } {
  const plan = projeterPlan(m, { direction: { x: 0, y: 0, z: -1 }, haut: { x: 0, y: 1, z: 0 } }, { plan: null });
  const { faces, aretes } = analyserToiture(m);
  const habTraits: { a: P2; b: P2; epais?: boolean }[] = [];
  const textes: { p: P2; cle: string; valeurs?: Record<string, string>; ancre?: "milieu"; cote?: P2 }[] = [];
  const cercles: { c: P2; r: number }[] = [];
  const diag = plan.cadre ? Math.hypot(plan.cadre.max.x - plan.cadre.min.x, plan.cadre.max.y - plan.cadre.min.y) : 1;
  const fl = Math.max(0.3, diag * 0.06);
  for (const f of faces) {
    const c = { x: f.centre.x, y: f.centre.y };
    const d = f.descente;
    const b = { x: c.x + d.x * fl, y: c.y + d.y * fl };
    habTraits.push({ a: { x: c.x - d.x * fl, y: c.y - d.y * fl }, b });
    // Pointe de flèche dans le sens de l'écoulement.
    const g = { x: -d.y, y: d.x };
    habTraits.push({ a: b, b: { x: b.x - d.x * fl * 0.3 + g.x * fl * 0.15, y: b.y - d.y * fl * 0.3 + g.y * fl * 0.15 } });
    habTraits.push({ a: b, b: { x: b.x - d.x * fl * 0.3 - g.x * fl * 0.15, y: b.y - d.y * fl * 0.3 - g.y * fl * 0.15 } });
    const valeur = t.unite === "pourcent" ? Math.round(f.pente * 1000) / 10 : Math.round((Math.atan(f.pente) * 180) / Math.PI * 10) / 10;
    textes.push({ p: c, cle: t.unite, valeurs: { v: String(valeur) }, cote: g.x < 0 || (g.x === 0 && g.y < 0) ? { x: -g.x, y: -g.y } : g });
  }
  // Étiquettes d'arêtes décalées à côté du trait, du côté opposé au centre du toit (hors du dessin pour un égout).
  const centre = plan.cadre ? { x: (plan.cadre.min.x + plan.cadre.max.x) / 2, y: (plan.cadre.min.y + plan.cadre.max.y) / 2 } : { x: 0, y: 0 };
  for (const a of aretes) {
    const milieu = { x: (a.a.x + a.b.x) / 2, y: (a.a.y + a.b.y) / 2 };
    const l = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y) || 1;
    let n = { x: -(a.b.y - a.a.y) / l, y: (a.b.x - a.a.x) / l };
    if ((milieu.x - centre.x) * n.x + (milieu.y - centre.y) * n.y < 0) n = { x: -n.x, y: -n.y };

    habTraits.push({ a: { x: a.a.x, y: a.a.y }, b: { x: a.b.x, y: a.b.y }, epais: a.genre === "faitage" || a.genre === "egout" });
    textes.push({ p: milieu, cle: a.genre, cote: n });
  }
  if (t.descentes) {
    const vus = new Set<string>();
    const geo = geometrieVisible(m);
    for (const ar of geo.aretes) {
      if (ar.balise !== t.descentes) continue;
      const v = sub(ar.b, ar.a);
      if (len(v) < 1e-9 || Math.abs(v.z) / len(v) < 0.99) continue;
      const k = `${ar.a.x.toFixed(3)},${ar.a.y.toFixed(3)}`;
      if (vus.has(k)) continue;
      vus.add(k);
      cercles.push({ c: { x: ar.a.x, y: ar.a.y }, r: Math.max(0.05, fl * 0.12) });
      textes.push({ p: { x: ar.a.x, y: ar.a.y - fl * 0.35 }, cle: "descente", ancre: "milieu" });
    }
  }
  void cross;
  return { plan, habillage: { traits: habTraits, textes, cercles } };
}
