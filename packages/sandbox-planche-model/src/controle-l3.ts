/**
 * Cas 2 du catalogue, lot 3 (27 novembre 2026) : contrôle du modèle. Pur : ni React, ni DOM.
 *
 * - Relevé des défauts de la racine, sans rien modifier : faces ou objets superposés en double sous un seuil (n° 20),
 *   sommets presque confondus et angles presque droits (n° 54), faces presque horizontales ou verticales (n° 58), objets
 *   sans balise et géométrie hors objet (n° 52), géométrie éloignée de l'origine (n° 89).
 * - Parcours des défauts un à un (n° 46) et correction proposée, appliquée seulement sur demande, en un geste (n° 54, 58).
 * - Préparation d'un fond DAO importé : aplatir, souder les extrémités, créer les faces (n° 23).
 * - Faces intérieures retirées et volumes adjacents fusionnés (n° 113).
 * - Complétude des pièces du permis depuis un fichier de règles sourcé (n° 26) et site avant émission (n° 75).
 *
 * Les seuils sont des tolérances de dessin saisies dans le panneau, gardées avec le modèle ; aucun seuil réglementaire.
 * La liste des éléments attendus par pièce n'est pas dans Fadi : elle vient du fichier de règles, archivé avec le modèle.
 */
import { REGLAGES_DEFAUT, type ReglagesPlanche, annotationsDe } from "./annotations.js";
import { nordEstEvalue, type Emplacement } from "./emplacement.js";
import {
  type Contexte,
  type Face,
  type Id,
  type Modele,
  type Resultat,
  aretesDeFace,
  contexte,
  deplacer,
  eclater,
  effacerAretes,
  effacerEntites,
  estSolide,
  facesDeLArete,
  grouper,
  inverserMatrice,
  matriceChemin,
  matriceMonde,
  modifierAnnotations,
  ajouterSegments,
  reporterAttributs,
  type AttributsReportArete,
  type AttributsReportFace,
} from "./geometrie-libre.js";
import type { ArchiveFichier, MotifRefusArchive } from "./fichiers-extensions.js";
import { modeleCompte } from "./variantes-vue.js";
import { type Vec3, TOL, add, dist, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

// ————————————————————————————————————————————————————————————— Réglages du contrôle

/** Tolérances du relevé (longueurs en mètres, angles en degrés), saisies par l'utilisateur. */
export interface ReglagesControle {
  /** Faces ou objets considérés en double à moins de cette distance. */
  readonly superposition: number;
  /** Sommets presque confondus à moins de cette distance. */
  readonly confondus: number;
  /** Angle presque droit : écart à 90° au plus. */
  readonly angleDroit: number;
  /** Face presque horizontale ou verticale : écart au plus. */
  readonly planeite: number;
  /** Géométrie éloignée de l'origine au-delà de cette distance. */
  readonly eloignement: number;
  /** (Cas 4, suite C1, point 1 : D4-F5-039) Extrémité de mur non raccordée à moins de cette distance d'un autre mur (m). */
  readonly raccord: number;
  /** (D4-F5-039) Départ ou arrivée d'escalier à plus de cette distance du niveau fini attendu (m). */
  readonly escalier: number;
}

/** Tolérances d'origine du panneau (outil de dessin, pas une exigence) : 1 mm, 1 mm, 0,5°, 2°, 1 km, 0,10 m, 0,02 m. */
export const REGLAGES_CONTROLE_DEFAUT: ReglagesControle = Object.freeze({ superposition: 0.001, confondus: 0.001, angleDroit: 0.5, planeite: 2, eloignement: 1000, raccord: 0.1, escalier: 0.02 });

const reglages = (m: Modele): ReglagesPlanche => annotationsDe(m.annotations).reglages ?? REGLAGES_DEFAUT;

export function reglagesControle(m: Modele): ReglagesControle {
  return { ...REGLAGES_CONTROLE_DEFAUT, ...(reglages(m).controle ?? {}) };
}

/** Change une ou plusieurs tolérances ; une valeur négative, nulle ou non finie est refusée. */
export function changerReglagesControle(m: Modele, r: Partial<ReglagesControle>): Resultat {
  for (const [k, v] of Object.entries(r)) if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) throw new RangeError(`Tolérance « ${k} » : saisissez une valeur positive.`);
  const suite = { ...reglagesControle(m), ...r };
  return modifierAnnotations(m, (a) => {
    a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), controle: suite };
  });
}

// ————————————————————————————————————————————————————————————— Relevé des défauts

export type GenreDefaut = "face-double" | "objet-double" | "confondus" | "angle-droit" | "presque-horizontale" | "presque-verticale" | "sans-balise" | "hors-objet" | "eloignee";
/** Rubriques du relevé, dans l'ordre du panneau. */
export const RUBRIQUES_CONTROLE = ["superposition", "confondus", "angleDroit", "planeite", "sansBalise", "horsObjet", "eloignee"] as const;
export type RubriqueControle = (typeof RUBRIQUES_CONTROLE)[number];
export type CorrectionDefaut = "supprimer-double" | "souder" | "redresser-angle" | "redresser-horizontale" | "redresser-verticale" | "grouper";

export interface Defaut {
  readonly genre: GenreDefaut;
  /** Entités sélectionnables qui portent le défaut (arêtes, faces ou objets de la racine). */
  readonly ids: readonly Id[];
  /** Sommets en cause (souder, redresser). */
  readonly sommets: readonly Id[];
  /** Point où cadrer la vue. */
  readonly position: Vec3;
  /** Mesure du défaut : distance en mètres, écart en degrés, ou nombre d'entités. */
  readonly valeur: number;
  /** Objet de la racine qui le porte (nom affiché), ou aucun. */
  readonly objet?: Id;
  readonly correction?: CorrectionDefaut;
}

export const rubriqueDe = (g: GenreDefaut): RubriqueControle =>
  g === "face-double" || g === "objet-double" ? "superposition" : g === "confondus" ? "confondus" : g === "angle-droit" ? "angleDroit" : g === "presque-horizontale" || g === "presque-verticale" ? "planeite" : g === "sans-balise" ? "sansBalise" : g === "hors-objet" ? "horsObjet" : "eloignee";

const RAD = Math.PI / 180;
const EPS_ANGLE = 1e-6;
const pos = (c: Contexte, s: Id): Vec3 => c.sommets[s]?.position ?? v3(0, 0, 0);
const centre = (ps: readonly Vec3[]): Vec3 => scale(ps.reduce((s, p) => add(s, p), v3(0, 0, 0)), 1 / Math.max(1, ps.length));
const translationDe = (t: readonly number[]): Vec3 => v3(t[3] ?? 0, t[7] ?? 0, t[11] ?? 0);

/** Arêtes de la racine qui touchent l'un des sommets. */
function aretesDesSommets(c: Contexte, sommets: readonly Id[]): Id[] {
  const s = new Set(sommets);
  return Object.values(c.aretes).filter((a) => s.has(a.a) || s.has(a.b)).map((a) => a.id);
}

/** Paires de sommets à moins de `d` (grille de pas `d`), triées. */
function pairesProches(c: Contexte, d: number): [Id, Id, number][] {
  const grille = new Map<string, Id[]>();
  const cle = (p: Vec3) => `${Math.floor(p.x / d)}|${Math.floor(p.y / d)}|${Math.floor(p.z / d)}`;
  for (const s of Object.values(c.sommets)) {
    const k = cle(s.position);
    grille.set(k, [...(grille.get(k) ?? []), s.id]);
  }
  const paires: [Id, Id, number][] = [];
  for (const s of Object.values(c.sommets)) {
    const p = s.position;
    const [i, j, k] = [Math.floor(p.x / d), Math.floor(p.y / d), Math.floor(p.z / d)];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let e = -1; e <= 1; e++)
          for (const t of grille.get(`${i + a}|${j + b}|${k + e}`) ?? []) {
            if (t <= s.id) continue;
            const l = dist(p, pos(c, t));
            if (l > TOL && l <= d) paires.push([s.id, t, l]);
          }
  }
  return paires.sort((x, y) => (x[0] + x[1] < y[0] + y[1] ? -1 : 1));
}

/** Coins de faces : (sommet, voisin précédent, voisin suivant), chacun une seule fois. */
function coins(c: Contexte): { s: Id; p: Id; q: Id; face: Id }[] {
  const vus = new Set<string>();
  const liste: { s: Id; p: Id; q: Id; face: Id }[] = [];
  for (const f of Object.values(c.faces)) {
    for (const b of [f.exterieur, ...f.trous]) {
      for (let i = 0; i < b.length; i++) {
        const s = b[i] as Id;
        const p = b[(i + b.length - 1) % b.length] as Id;
        const q = b[(i + 1) % b.length] as Id;
        const k = `${s}|${p < q ? p : q}|${p < q ? q : p}`;
        if (vus.has(k)) continue;
        vus.add(k);
        liste.push({ s, p, q, face: f.id });
      }
    }
  }
  return liste;
}

/** Deux faces ont les mêmes trous : même nombre, et chaque trou de l'une a son pendant (sommets à moins du seuil) dans l'autre. */
function memesTrous(c: Contexte, f: Face, g: Face, seuil: number): boolean {
  if (f.trous.length !== g.trous.length) return false;
  const restants = g.trous.map((t) => t.map((s) => pos(c, s)));
  for (const t of f.trous) {
    const pt = t.map((s) => pos(c, s));
    const k = restants.findIndex((u) => u.length === pt.length && pt.every((p) => u.some((q) => dist(p, q) <= seuil)));
    if (k < 0) return false;
    restants.splice(k, 1);
  }
  return true;
}

/** Relevé de la racine, base et variante active (le contenu des objets n'est pas parcouru) : rien n'est modifié. */
export function releverDefauts(m: Modele, r: ReglagesControle = reglagesControle(m)): Defaut[] {
  const c = modeleCompte(m).racine;
  const defauts: Defaut[] = [];
  // Faces en double : même nombre de sommets, chacun à moins du seuil d'un sommet de l'autre face.
  const faces = Object.values(c.faces).filter((f) => !f.masquee);
  const vuesDoubles = new Set<Id>();
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]!;
    if (vuesDoubles.has(f.id)) continue;
    const pf = f.exterieur.map((s) => pos(c, s));
    const cf = centre(pf);
    for (let j = i + 1; j < faces.length; j++) {
      const g = faces[j]!;
      if (vuesDoubles.has(g.id) || g.exterieur.length !== f.exterieur.length) continue;
      const pg = g.exterieur.map((s) => pos(c, s));
      if (dist(cf, centre(pg)) > r.superposition + TOL) continue;
      if (!pf.every((p) => pg.some((q) => dist(p, q) <= r.superposition + TOL))) continue;
      // Les trous comptent aussi : une face percée n'est jamais le double d'une face pleine (suppression proposée).
      if (!memesTrous(c, f, g, r.superposition + TOL)) continue;
      vuesDoubles.add(g.id);
      const ecart = Math.max(...pf.map((p) => Math.min(...pg.map((q) => dist(p, q)))));
      defauts.push({ genre: "face-double", ids: [f.id, g.id], sommets: [], position: cf, valeur: ecart, correction: "supprimer-double" });
    }
  }
  // Objets en double : même définition, même rotation, positions à moins du seuil.
  const occs = Object.values(c.occurrences).filter((o) => !o.masquee);
  const vusObjets = new Set<Id>();
  for (let i = 0; i < occs.length; i++) {
    const o = occs[i]!;
    for (let j = i + 1; j < occs.length; j++) {
      const p = occs[j]!;
      if (vusObjets.has(p.id) || p.definition !== o.definition) continue;
      const memeRotation = [0, 1, 2, 4, 5, 6, 8, 9, 10].every((k) => Math.abs((o.transformation[k] ?? 0) - (p.transformation[k] ?? 0)) <= 1e-9);
      const ecart = dist(translationDe(o.transformation), translationDe(p.transformation));
      if (!memeRotation || ecart > r.superposition + TOL) continue;
      vusObjets.add(p.id);
      defauts.push({ genre: "objet-double", ids: [o.id, p.id], sommets: [], position: translationDe(o.transformation), valeur: ecart, objet: p.id, correction: "supprimer-double" });
    }
  }
  // Sommets presque confondus.
  for (const [a, b, l] of pairesProches(c, r.confondus)) {
    defauts.push({ genre: "confondus", ids: aretesDesSommets(c, [a, b]), sommets: [a, b], position: pos(c, a), valeur: l, correction: "souder" });
  }
  // Angles presque droits (coins de faces).
  for (const k of coins(c)) {
    const u = sub(pos(c, k.p), pos(c, k.s));
    const w = sub(pos(c, k.q), pos(c, k.s));
    if (len(u) <= TOL || len(w) <= TOL) continue;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(normalize(u), normalize(w))))) / RAD;
    const ecart = Math.abs(angle - 90);
    if (ecart > EPS_ANGLE && ecart <= r.angleDroit) defauts.push({ genre: "angle-droit", ids: aretesDesSommets(c, [k.s]).filter((id) => [k.p, k.q].includes(c.aretes[id]!.a) || [k.p, k.q].includes(c.aretes[id]!.b)), sommets: [k.s, k.p, k.q], position: pos(c, k.s), valeur: angle, correction: "redresser-angle" });
  }
  // Faces presque horizontales ou verticales.
  for (const f of faces) {
    const n = normalize(f.normale);
    const versHaut = Math.acos(Math.min(1, Math.abs(n.z))) / RAD; // 0 = horizontale
    const versVertical = 90 - versHaut; // 0 = verticale
    const ps = f.exterieur.map((s) => pos(c, s));
    // Tous les contours (extérieur et trous) sont redressés ensemble : la face reste plane.
    const contours = [...f.exterieur, ...f.trous.flat()];
    if (versHaut > EPS_ANGLE && versHaut <= r.planeite) defauts.push({ genre: "presque-horizontale", ids: [f.id], sommets: contours, position: centre(ps), valeur: versHaut, correction: "redresser-horizontale" });
    else if (versVertical > EPS_ANGLE && versVertical <= r.planeite) defauts.push({ genre: "presque-verticale", ids: [f.id], sommets: contours, position: centre(ps), valeur: versVertical, correction: "redresser-verticale" });
  }
  // Objets sans balise.
  for (const o of occs) if (o.balise === undefined) defauts.push({ genre: "sans-balise", ids: [o.id], sommets: [], position: translationDe(o.transformation), valeur: 1, objet: o.id });
  // Géométrie hors objet (arêtes et faces de la racine), un seul défaut.
  const libres = [...Object.values(c.faces).filter((f) => !f.masquee).map((f) => f.id), ...Object.values(c.aretes).map((a) => a.id)];
  const aretesLibres = Object.keys(c.aretes).length;
  if (aretesLibres > 0) defauts.push({ genre: "hors-objet", ids: libres, sommets: [], position: centre(Object.values(c.sommets).map((s) => s.position)), valeur: aretesLibres, correction: "grouper" });
  // Géométrie éloignée de l'origine : sommets de la racine et objets.
  const loin = [...Object.values(c.aretes).filter((a) => len(pos(c, a.a)) > r.eloignement || len(pos(c, a.b)) > r.eloignement).map((a) => ({ id: a.id, p: len(pos(c, a.a)) > len(pos(c, a.b)) ? pos(c, a.a) : pos(c, a.b) })), ...occs.filter((o) => len(translationDe(o.transformation)) > r.eloignement).map((o) => ({ id: o.id, p: translationDe(o.transformation) }))];
  if (loin.length) {
    const plus = loin.reduce((x, y) => (len(y.p) > len(x.p) ? y : x));
    defauts.push({ genre: "eloignee", ids: loin.map((x) => x.id), sommets: [], position: plus.p, valeur: len(plus.p) });
  }
  return defauts;
}

/** Nombre de défauts par rubrique du panneau. */
export function compterDefauts(defauts: readonly Defaut[]): Readonly<Record<RubriqueControle, number>> {
  const n = Object.fromEntries(RUBRIQUES_CONTROLE.map((r) => [r, 0])) as Record<RubriqueControle, number>;
  for (const d of defauts) n[rubriqueDe(d.genre)] += d.genre === "hors-objet" ? d.valeur : 1;
  return n;
}

/** Indice suivant (ou précédent) dans la liste des défauts, en boucle ; −1 sans défaut. */
export function indiceDefaut(n: number, courant: number, sens: 1 | -1): number {
  if (n <= 0) return -1;
  if (courant < 0 || courant >= n) return sens === 1 ? 0 : n - 1;
  return (courant + sens + n) % n;
}

/** Correction proposée d'un défaut, appliquée en une opération ; refusée si le défaut n'en a pas. */
export function corrigerDefaut(m: Modele, d: Defaut): Resultat {
  const c = m.racine;
  switch (d.correction) {
    case "supprimer-double":
      return effacerEntites(m, [d.ids[1] as Id]);
    case "souder": {
      const [a, b] = d.sommets as [Id, Id];
      return deplacer(m, [b], sub(pos(c, a), pos(c, b)));
    }
    case "redresser-angle": {
      // Le second côté est tourné dans le plan du coin pour former 90°, sa longueur gardée.
      const [s, p, q] = d.sommets as [Id, Id, Id];
      const u = normalize(sub(pos(c, p), pos(c, s)));
      const w = sub(pos(c, q), pos(c, s));
      const perp = sub(w, scale(u, dot(w, u)));
      if (len(perp) <= TOL) break;
      return deplacer(m, [q], sub(add(pos(c, s), scale(normalize(perp), len(w))), pos(c, q)));
    }
    case "redresser-horizontale": {
      const z = d.sommets.reduce((t, s) => t + pos(c, s).z, 0) / d.sommets.length;
      return enchainer(m, d.sommets.map((s) => (mm: Modele) => deplacer(mm, [s], v3(0, 0, z - pos(mm.racine, s).z))));
    }
    case "redresser-verticale": {
      const f = c.faces[d.ids[0] as Id];
      const h = f ? v3(f.normale.x, f.normale.y, 0) : v3(0, 0, 0);
      if (len(h) <= TOL) break;
      const n = normalize(h);
      return enchainer(m, d.sommets.map((s) => (mm: Modele) => deplacer(mm, [s], scale(n, -dot(sub(pos(mm.racine, s), d.position), n)))));
    }
    case "grouper":
      return grouper(m, d.ids);
    default:
      break;
  }
  throw new RangeError("Ce défaut n'a pas de correction proposée.");
}

function enchainer(m: Modele, etapes: readonly ((m: Modele) => Resultat)[]): Resultat {
  let r: Resultat = { modele: m } as Resultat;
  for (const e of etapes) {
    const p = Object.keys(r.modele.racine.sommets).length;
    try {
      r = e(r.modele);
    } catch {
      // Un sommet déjà fusionné par l'étape précédente n'existe plus : rien à faire pour lui.
      if (Object.keys(r.modele.racine.sommets).length !== p) continue;
      throw new RangeError("La correction n'a pas pu être appliquée.");
    }
  }
  return r;
}

// ————————————————————————————————————————————————————————————— Fond DAO importé (n° 23)

export interface OptionsFondDao {
  readonly aplatir: boolean;
  /** Cote d'aplatissement (m), saisie ou relevée sur un point désigné ; absente = z = 0 (F06, lot 1). */
  readonly cote?: number;
  /** Tolérance de soudure des extrémités (m) ; null = pas de soudure. */
  readonly souder: number | null;
  readonly faces: boolean;
  /**
   * Arêtes choisies dans le contexte (F06, lot 1) : seules elles sont préparées. Un sommet ne bouge que si toutes ses
   * arêtes sont choisies ; une extrémité choisie peut se souder sur un sommet non choisi, qui lui ne bouge pas. Absent =
   * tout le contexte.
   */
  readonly aretes?: readonly Id[];
}

export interface BilanFondDao {
  readonly aplatis: number;
  readonly soudures: number;
  readonly faces: number;
}

/**
 * Prépare la géométrie d'un contexte (un import ouvert ou désigné par `dans`) : chaque sommet ramené à la cote choisie
 * (z = 0 par défaut), extrémités proches soudées sur la première, puis les traits redessinés pour que les contours fermés
 * deviennent des faces. Avec `aretes`, seules les arêtes choisies sont préparées ; les autres restent telles quelles.
 */
export function preparerFondDao(m: Modele, o: OptionsFondDao, dans?: Id): Resultat & { bilan: BilanFondDao } {
  const opt = dans !== undefined ? { dans } : {};
  const c0 = contexte(m, dans);
  const faces0 = Object.keys(c0.faces).length;
  const cote = o.cote ?? 0;
  if (!Number.isFinite(cote)) throw new RangeError("Cote d'aplatissement : saisissez une valeur en mètres.");
  // Arêtes préparées : les choisies, sinon toutes. Un sommet n'est mobile que si toutes ses arêtes sont préparées.
  if (o.aretes !== undefined) {
    if (o.aretes.length === 0) throw new RangeError("Choisissez au moins une arête de l'import.");
    for (const id of o.aretes) if (!c0.aretes[id]) throw new RangeError("Choisissez des arêtes de l'import ouvert.");
  }
  const choisies = new Set<Id>(o.aretes ?? Object.keys(c0.aretes));
  const preparees = Object.values(c0.aretes).filter((a) => choisies.has(a.id));
  const fixes = new Set<Id>();
  for (const a of Object.values(c0.aretes)) if (!choisies.has(a.id)) fixes.add(a.a).add(a.b);
  const mobile = (s: Id) => !fixes.has(s);
  const horsCote = (s: Id) => mobile(s) && Math.abs(pos(c0, s).z - cote) > TOL;
  const aplatis = o.aplatir ? preparees.filter((a) => horsCote(a.a) || horsCote(a.b)).length : 0;
  // Positions cibles de chaque sommet : aplatie (s'il est mobile), puis soudée sur le représentant de sa grappe.
  const cible = new Map<Id, Vec3>(Object.values(c0.sommets).map((s) => [s.id, o.aplatir && mobile(s.id) ? v3(s.position.x, s.position.y, cote) : s.position]));
  let soudures = 0;
  if (o.souder !== null) {
    if (!(o.souder > 0)) throw new RangeError("Tolérance de soudure : saisissez une valeur positive.");
    // Les sommets fixes passent d'abord : une extrémité choisie se soude sur eux, eux ne bougent jamais.
    const ids = [...[...cible.keys()].filter((s) => !mobile(s)).sort(), ...[...cible.keys()].filter(mobile).sort()];
    const rep = new Map<Id, Id>();
    // F06, lot 2 : voisins cherchés dans une grille de pas égal à la tolérance (gros imports), et non plus parmi tous.
    const voisins = grilleVoisins(ids.map((s) => [s, cible.get(s)!] as const), o.souder + TOL);
    for (const a of ids) {
      if (rep.has(a)) continue;
      rep.set(a, a);
      for (const b of voisins(cible.get(a)!)) {
        if (rep.has(b) || !mobile(b)) continue;
        const l = dist(cible.get(a)!, cible.get(b)!);
        if (l <= o.souder + TOL) {
          rep.set(b, a);
          if (l > TOL) soudures++;
        }
      }
    }
    for (const [b, a] of rep) cible.set(b, cible.get(a)!);
    // Arêtes choisies : une extrémité restée seule se soude aussi sur l'intérieur d'une arête non choisie, projetée sur
    // elle ; l'arête non choisie ne bouge pas, elle est seulement coupée au point de raccord par le redessin.
    if (o.aretes !== undefined) {
      const fixesSeg = Object.values(c0.aretes).filter((a) => !choisies.has(a.id)).map((a) => [pos(c0, a.a), pos(c0, a.b)] as const);
      const seules = [...rep].filter(([b, a]) => a === b && mobile(b)).map(([b]) => b);
      for (const s of seules) {
        const p = cible.get(s)!;
        let mieux: { q: Vec3; d: number } | null = null;
        for (const [u, w] of fixesSeg) {
          const uw = sub(w, u);
          const l2 = dot(uw, uw);
          if (l2 <= TOL * TOL) continue;
          const t = dot(sub(p, u), uw) / l2;
          if (t <= 0 || t >= 1) continue;
          const q = add(u, scale(uw, t));
          const d = dist(p, q);
          if (d <= o.souder + TOL && (mieux === null || d < mieux.d)) mieux = { q, d };
        }
        if (mieux) {
          // Le représentant et les extrémités déjà soudées sur lui rejoignent ensemble le point de raccord.
          for (const [b, r] of rep) if (r === s) cible.set(b, mieux.q);
          if (mieux.d > TOL) soudures++;
        }
      }
    }
  }
  const segments = preparees.map((a) => [cible.get(a.a)!, cible.get(a.b)!] as const).filter(([p, q]) => dist(p, q) > TOL);
  let suite: Resultat = { modele: m } as Resultat;
  if (o.faces || aplatis > 0 || soudures > 0) {
    // Redessiner les traits préparés : l'insertion fusionne les extrémités communes et ferme les contours en faces.
    const ids = preparees.map((a) => a.id);
    const vide = ids.length ? effacerAretes(m, ids, opt) : { modele: m };
    let r: Resultat = segments.length ? ajouterSegments(vide.modele, segments, opt) : (vide as Resultat);
    if (!o.faces) {
      // Faces non demandées : celles que le redessin a créées sont retirées, les traits restent.
      const avant = new Set(Object.keys(c0.faces));
      const nouvelles = Object.keys(contexte(r.modele, dans).faces).filter((f) => !avant.has(f));
      if (nouvelles.length) r = effacerEntites(r.modele, nouvelles, opt);
    }
    // Rien d'aplati, de soudé ni de face nouvelle : la géométrie d'origine est gardée telle quelle.
    if (aplatis > 0 || soudures > 0 || Object.keys(contexte(r.modele, dans).faces).length > faces0) suite = reporterAttributsDao(r, c0, cible, opt);
  }
  const faces = Math.max(0, Object.keys(contexte(suite.modele, dans).faces).length - faces0);
  return { ...suite, bilan: { aplatis, soudures, faces } };
}

/**
 * Cote d'aplatissement relevée sur un point désigné dans la vue (F06, lot 1) : le point est pointé dans le monde, la
 * cote est celle du repère du fond DAO (import ouvert ou désigné par `dans`), comme le z = 0 d'origine. `chemin` (racine →
 * `dans`) désigne l'instance éditée quand l'import est dans un composant posé plusieurs fois.
 */
export function coteDuPoint(m: Modele, point: Vec3, dans?: Id, chemin?: readonly Id[]): number {
  if (dans === undefined) return point.z;
  const W = chemin && chemin.length > 0 && chemin[chemin.length - 1] === dans ? matriceChemin(m, chemin) : matriceMonde(m, dans);
  const Wi = W ? inverserMatrice(W) : null;
  if (!Wi) throw new RangeError("Cote : le repère de l'import est illisible.");
  const z = (Wi[8] ?? 0) * point.x + (Wi[9] ?? 0) * point.y + (Wi[10] ?? 0) * point.z + (Wi[11] ?? 0);
  return Math.abs(z) < 1e-9 ? 0 : z;
}

/** Tolérance de soudure proposée à l'ouverture du fond DAO (m). */
export const TOLERANCE_FOND_DAO = 0.005;

/** Grille de voisinage de pas `d` : rend les identifiants des cellules qui entourent un point (candidats à moins de `d`). */
function grilleVoisins(points: readonly (readonly [Id, Vec3])[], d: number): (p: Vec3) => Id[] {
  const grille = new Map<string, Id[]>();
  const k = (x: number) => Math.floor(x / d);
  for (const [id, p] of points) {
    const c = `${k(p.x)}|${k(p.y)}|${k(p.z)}`;
    const l = grille.get(c);
    if (l) l.push(id);
    else grille.set(c, [id]);
  }
  return (p) => {
    const [i, j, l] = [k(p.x), k(p.y), k(p.z)];
    const r: Id[] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) r.push(...(grille.get(`${i + a}|${j + b}|${l + e}`) ?? []));
    return r;
  };
}

/** Ce qui empêche une face dans un fond DAO (F06, lot 2) : extrémité seule, ou écart entre deux extrémités. */
export interface PointFondDao {
  readonly genre: "bout-ouvert" | "ecart";
  /** Sommets en cause : l'extrémité seule, ou les deux extrémités de l'écart. */
  readonly sommets: readonly Id[];
  /** Arêtes qui portent le point (sélectionnables dans l'import). */
  readonly aretes: readonly Id[];
  /** Point où cadrer la vue, dans le monde. */
  readonly position: Vec3;
  /** Longueur de l'écart (m) ; 0 pour un bout ouvert. */
  readonly valeur: number;
}

/**
 * Bouts ouverts et écarts d'un fond DAO (F06, lot 2, point 65) : une extrémité (sommet d'une seule arête) que la
 * préparation ne soudera pas. Si un autre sommet est plus loin que la tolérance mais à 10 fois elle au plus, c'est un
 * écart (compté une fois par paire) ; sinon un bout ouvert. Rien n'est modifié. Les positions sont comparées comme la
 * préparation les verra (aplaties sur la cote si demandé) ; avec `aretes`, seules les extrémités choisies sont relevées.
 * `chemin` (racine → `dans`) donne les positions dans le monde pour l'instance ouverte.
 */
export function pointsFondDao(m: Modele, o: OptionsFondDao, dans?: Id, chemin?: readonly Id[]): PointFondDao[] {
  const c = contexte(m, dans);
  const tol = o.souder ?? TOL;
  const borne = 10 * (o.souder ?? TOLERANCE_FOND_DAO);
  const cote = o.cote ?? 0;
  const ou = (s: Id): Vec3 => {
    const p = pos(c, s);
    return o.aplatir ? v3(p.x, p.y, cote) : p;
  };
  const degre = new Map<Id, Id[]>();
  for (const a of Object.values(c.aretes)) for (const s of [a.a, a.b]) degre.set(s, [...(degre.get(s) ?? []), a.id]);
  const choisies = o.aretes ? new Set(o.aretes) : null;
  const bouts = [...degre].filter(([, l]) => l.length === 1 && (!choisies || choisies.has(l[0]!))).map(([s]) => s).sort();
  const voisins = grilleVoisins(Object.keys(c.sommets).map((s) => [s, ou(s)] as const), borne + TOL);
  const W = dans === undefined ? null : chemin && chemin.length > 0 && chemin[chemin.length - 1] === dans ? matriceChemin(m, chemin) : matriceMonde(m, dans);
  const monde = (p: Vec3): Vec3 => (W ? v3(W[0]! * p.x + W[1]! * p.y + W[2]! * p.z + W[3]!, W[4]! * p.x + W[5]! * p.y + W[6]! * p.z + W[7]!, W[8]! * p.x + W[9]! * p.y + W[10]! * p.z + W[11]!) : p);
  const points: PointFondDao[] = [];
  const vues = new Set<string>();
  for (const s of bouts) {
    const arete = c.aretes[degre.get(s)![0]!]!;
    const autre = arete.a === s ? arete.b : arete.a;
    let proche: { t: Id; d: number } | null = null;
    for (const t of voisins(ou(s))) {
      if (t === s || t === autre) continue;
      const d = dist(ou(s), ou(t));
      if (proche === null || d < proche.d || (d === proche.d && t < proche.t)) proche = { t, d };
    }
    // À la tolérance ou moins : la préparation le soude, ce n'est pas un obstacle.
    if (proche && proche.d <= tol + TOL) continue;
    if (proche && proche.d <= borne + TOL) {
      const cle = [s, proche.t].sort().join("|");
      if (vues.has(cle)) continue;
      vues.add(cle);
      const milieu = scale(add(ou(s), ou(proche.t)), 0.5);
      points.push({ genre: "ecart", sommets: [s, proche.t], aretes: [...new Set([...degre.get(s)!, ...(degre.get(proche.t) ?? [])])], position: monde(milieu), valeur: proche.d });
    } else points.push({ genre: "bout-ouvert", sommets: [s], aretes: [arete.id], position: monde(ou(s)), valeur: 0 });
  }
  return points;
}

/**
 * Soude un écart du fond DAO (F06, lot 2) : ses deux extrémités se rejoignent au milieu, en un pas ; les traits touchés
 * sont redessinés, ce qui ferme le contour en face si `faces` est demandé. Rien d'autre ne bouge.
 */
export function souderEcartFondDao(m: Modele, point: PointFondDao, o: Pick<OptionsFondDao, "faces">, dans?: Id): Resultat {
  if (point.genre !== "ecart" || point.sommets.length !== 2) throw new RangeError("Seul un écart se soude ; un bout ouvert est seulement montré.");
  const opt = dans !== undefined ? { dans } : {};
  const c0 = contexte(m, dans);
  const [a, b] = point.sommets as [Id, Id];
  if (!c0.sommets[a] || !c0.sommets[b]) throw new RangeError("Cet écart n'existe plus : relancez l'aperçu.");
  const milieu = scale(add(pos(c0, a), pos(c0, b)), 0.5);
  const cible = new Map<Id, Vec3>([
    [a, milieu],
    [b, milieu],
  ]);
  const touchees = Object.values(c0.aretes).filter((x) => cible.has(x.a) || cible.has(x.b));
  const ou = (s: Id) => cible.get(s) ?? pos(c0, s);
  const segments = touchees.map((x) => [ou(x.a), ou(x.b)] as const).filter(([p, q]) => dist(p, q) > TOL);
  const vide = effacerAretes(m, touchees.map((x) => x.id), opt);
  let r: Resultat = segments.length ? ajouterSegments(vide.modele, segments, opt) : (vide as Resultat);
  if (!o.faces) {
    const avant = new Set(Object.keys(c0.faces));
    const nouvelles = Object.keys(contexte(r.modele, dans).faces).filter((f) => !avant.has(f));
    if (nouvelles.length) r = effacerEntites(r.modele, nouvelles, opt);
  }
  return reporterAttributsDao(r, c0, cible, opt);
}

/** Clé de position d'un point (au dixième de millimètre) pour retrouver une face ou une arête après le redessin. */
const clePoint = (p: Vec3) => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
const cleContour = (ps: readonly Vec3[]) => ps.map(clePoint).sort().join(";");

/** Matières, masquage, adoucissement et courbe des faces et arêtes d'origine reportés sur leurs homologues redessinées. */
function reporterAttributsDao(r: Resultat, c0: Contexte, cible: ReadonlyMap<Id, Vec3>, opt: { dans?: Id }): Resultat {
  const ou = (s: Id) => cible.get(s) ?? pos(c0, s);
  const facesAvant = new Map<string, AttributsReportFace>();
  for (const f of Object.values(c0.faces)) {
    const x: AttributsReportFace = { ...(f.materiauRecto ? { materiauRecto: f.materiauRecto } : {}), ...(f.materiauVerso ? { materiauVerso: f.materiauVerso } : {}), ...(f.masquee ? { masquee: true } : {}) };
    if (Object.keys(x).length) facesAvant.set(cleContour([...f.exterieur, ...f.trous.flat()].map(ou)), x);
  }
  const aretesAvant = new Map<string, AttributsReportArete>();
  for (const a of Object.values(c0.aretes)) {
    const x: AttributsReportArete = { ...(a.adoucie ? { adoucie: true } : {}), ...(a.masquee ? { masquee: true } : {}), ...(a.courbe !== undefined ? { courbe: a.courbe } : {}) };
    if (Object.keys(x).length) aretesAvant.set(cleContour([ou(a.a), ou(a.b)]), x);
  }
  if (!facesAvant.size && !aretesAvant.size) return r;
  const c = contexte(r.modele, opt.dans);
  const faces = new Map<Id, AttributsReportFace>();
  for (const f of Object.values(c.faces)) {
    const x = facesAvant.get(cleContour([...f.exterieur, ...f.trous.flat()].map((s) => pos(c, s))));
    if (x) faces.set(f.id, x);
  }
  const aretes = new Map<Id, AttributsReportArete>();
  for (const a of Object.values(c.aretes)) {
    const x = aretesAvant.get(cleContour([pos(c, a.a), pos(c, a.b)]));
    if (x) aretes.set(a.id, x);
  }
  if (!faces.size && !aretes.size) return r;
  return { ...r, modele: reporterAttributs(r.modele, faces, aretes, opt).modele };
}

// ————————————————————————————————————————————————————————————— Faces intérieures, volumes fusionnés (n° 113)

/** Faces intérieures d'un contexte : chacune de leurs arêtes borde au moins trois faces. */
export function facesInterieures(m: Modele, dans?: Id): Id[] {
  const opt = dans !== undefined ? { dans } : {};
  const c = contexte(m, dans);
  const n = new Map<Id, number>();
  const nb = (a: Id) => n.get(a) ?? (n.set(a, facesDeLArete(m, a, opt).length), n.get(a)!);
  return Object.values(c.faces).filter((f) => aretesDeFace(m, f.id, opt).every((a) => nb(a) >= 3)).map((f) => f.id);
}

/** Retire les faces intérieures puis les arêtes entre deux faces coplanaires de même sens (les faces se rejoignent). */
export function supprimerFacesInterieures(m: Modele, dans?: Id): Resultat & { faces: number; aretes: number } {
  const opt = dans !== undefined ? { dans } : {};
  const interieures = facesInterieures(m, dans);
  let r: Resultat = interieures.length ? effacerEntites(m, interieures, opt) : ({ modele: m } as Resultat);
  const c = contexte(r.modele, dans);
  const plates = Object.values(c.aretes)
    .filter((a) => {
      const fs = facesDeLArete(r.modele, a.id, opt).map((id) => c.faces[id]);
      if (fs.length !== 2 || !fs[0] || !fs[1]) return false;
      const n0 = normalize(fs[0].normale);
      const n1 = normalize(fs[1].normale);
      return dot(n0, n1) > 1 - 1e-9 && Math.abs(dot(n0, sub(pos(c, fs[1].exterieur[0] as Id), pos(c, fs[0].exterieur[0] as Id)))) <= 1e-7;
    })
    .map((a) => a.id);
  if (plates.length) r = effacerAretes(r.modele, plates, opt);
  return { ...r, faces: interieures.length, aretes: plates.length };
}

/**
 * Fusionne des volumes adjacents (objets de la racine) : ils sont groupés, éclatés dans le nouveau groupe, puis faces
 * intérieures et cloisons retirées. Le résultat doit être un solide fermé, sinon l'opération est refusée.
 */
export function fusionnerVolumes(m: Modele, objets: readonly Id[]): Resultat & { occurrence: Id; faces: number; aretes: number } {
  if (objets.length < 2) throw new RangeError("Sélectionnez au moins deux volumes adjacents.");
  for (const id of objets) if (!m.racine.occurrences[id]) throw new RangeError("Sélectionnez des objets de la racine.");
  const g = grouper(m, objets);
  let mm = g.modele;
  const internes = Object.keys(contexte(mm, g.occurrence).occurrences);
  for (const id of internes) mm = eclater(mm, id, { dans: g.occurrence }).modele;
  const r = supprimerFacesInterieures(mm, g.occurrence);
  if (!estSolide(r.modele, g.occurrence)) throw new RangeError("Les volumes ne forment pas un solide fermé une fois fusionnés : opération refusée.");
  return { ...r, occurrence: g.occurrence, faces: r.faces, aretes: r.aretes };
}

// ————————————————————————————————————————————————————————————— Pièces du permis (n° 26) et site (n° 75)

/** Critères que la Planche sait constater ; tout autre critère du fichier est « non évaluable ». */
export const CRITERES_PIECES = ["emplacement", "nord", "altitude", "point-de-base", "systeme-vertical", "parcelle", "cotes", "niveaux", "textes", "geometrie"] as const;
export type CriterePiece = (typeof CRITERES_PIECES)[number];

export interface AttenduPiece {
  readonly libelle: string;
  readonly critere: string;
}
export interface PieceAttendue {
  readonly code: string;
  readonly libelle: string;
  readonly attendus: readonly AttenduPiece[];
}
/** Fichier de règles des pièces : source citée, archivé tel quel avec le modèle. */
export interface ReglesPieces {
  readonly source: string;
  readonly nomFichier: string;
  readonly texte: string;
  readonly pieces: readonly PieceAttendue[];
  /** Archive du fichier en base (`sandbox_fichiers_extensions`, D-GD-29), posée par l'interface après l'envoi. */
  readonly archive?: ArchiveFichier;
  /** Motif d'un archivage en base refusé : le fichier reste chargé, l'écart est montré. */
  readonly refusArchive?: MotifRefusArchive;
}

/** État du site de projet rattaché, lu par l'interface (base `sites_*`) : la Planche ne le devine pas. */
export interface EtatSite {
  readonly rattache: boolean;
  readonly parcelle: boolean;
  readonly nord: boolean;
  readonly altitude: boolean;
}

/** Ce qui se lit d'un site de projet ; une valeur non saisie y est `null`, jamais absente. */
interface SiteLu {
  readonly parcelle: object | null;
  readonly observations: { readonly nord: { readonly valeur: number } | null; readonly altitudeReference: { readonly valeur: number } | null };
}

/**
 * État lu du site rattaché et du ±0,00 de la Planche. Un nord ou une altitude de 0 est une valeur ; `null` n'en est pas
 * une. Le ±0,00 du projet, saisi sans site, vaut altitude déclarée.
 */
export function etatDuSite(site: SiteLu | null, altitudeZero: number | null | undefined): EtatSite | null {
  const zero = (altitudeZero ?? null) !== null;
  if (!site) return zero ? { rattache: false, parcelle: false, nord: false, altitude: true } : null;
  return { rattache: true, parcelle: site.parcelle !== null, nord: (site.observations.nord ?? null) !== null, altitude: zero || (site.observations.altitudeReference ?? null) !== null };
}

const texte = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Lit un fichier de règles JSON : `{ source, pieces: [{ code, libelle, attendus: [{ libelle, critere }] }] }`. */
export function lireReglesPieces(contenu: string, nomFichier: string): { readonly regles: ReglesPieces } | { readonly erreur: string } {
  let j: unknown;
  try {
    j = JSON.parse(contenu);
  } catch {
    return { erreur: "Le fichier n'est pas un JSON lisible." };
  }
  const o = j as { source?: unknown; pieces?: unknown };
  if (!o || typeof o !== "object") return { erreur: "Le fichier n'est pas un JSON lisible." };
  const source = texte(o.source);
  if (!source) return { erreur: "Le fichier doit citer sa source (texte et article)." };
  if (!Array.isArray(o.pieces) || o.pieces.length === 0) return { erreur: "Le fichier ne liste aucune pièce." };
  const pieces: PieceAttendue[] = [];
  for (const p of o.pieces as { code?: unknown; libelle?: unknown; attendus?: unknown }[]) {
    const code = texte(p?.code);
    if (!code || !Array.isArray(p.attendus)) return { erreur: "Chaque pièce doit avoir un code et une liste d'attendus." };
    const attendus = (p.attendus as { libelle?: unknown; critere?: unknown }[]).map((a) => ({ libelle: texte(a?.libelle), critere: texte(a?.critere) }));
    if (attendus.some((a) => !a.libelle || !a.critere)) return { erreur: `Pièce ${code} : chaque attendu doit avoir un libellé et un critère.` };
    pieces.push({ code, libelle: texte(p.libelle) || code, attendus });
  }
  return { regles: { source, nomFichier, texte: contenu, pieces } };
}

/** Archive le fichier de règles avec le modèle (un pas d'historique), ou le retire (`null`). */
export function poserReglesPieces(m: Modele, regles: ReglesPieces | null): Resultat {
  return modifierAnnotations(m, (a) => {
    const { reglesPieces: _r, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
    a.reglages = regles ? { ...reste, reglesPieces: regles } : reste;
  });
}

/**
 * `non-evalue` : le critère est connu, sa valeur n'a pas été saisie (nord, altitude) ; il manque à la pièce.
 * `non-evaluable` : rien ne permet de juger (critère inconnu, aucun site lu) ; il ne compte pas.
 */
export type EtatCritere = "present" | "absent" | "non-evalue" | "non-evaluable";

/** Même règle que l'export IFC : le 0° laissé par défaut n'est pas un nord déclaré. */
const nordDeclare = (e: Emplacement | undefined, site: EtatSite | null) => site?.nord === true || nordEstEvalue(e ?? null, null);
const altitudeDeclaree = (e: Emplacement | undefined, site: EtatSite | null) => site?.altitude === true || e?.altitude !== undefined;

/** Constate un critère dans le modèle (et le site lu par l'interface). */
export function constaterCritere(m: Modele, critere: string, site: EtatSite | null): EtatCritere {
  const r = reglages(m);
  const a = annotationsDe(m.annotations);
  const oui = (b: boolean): EtatCritere => (b ? "present" : "absent");
  switch (critere as CriterePiece) {
    case "emplacement":
      return oui(r.emplacement !== undefined);
    case "nord":
      return nordDeclare(r.emplacement, site) ? "present" : "non-evalue";
    case "altitude":
      return altitudeDeclaree(r.emplacement, site) ? "present" : "non-evalue";
    case "point-de-base":
      return oui(r.pointDeBase !== undefined);
    case "systeme-vertical":
      return oui(r.pointDeBase?.systemeVertical !== undefined);
    case "parcelle":
      return site?.rattache ? oui(site.parcelle) : "non-evaluable";
    case "cotes":
      return oui(Object.keys(a.cotes).length > 0);
    case "niveaux":
      return oui(Object.keys(a.niveaux ?? {}).length > 0);
    case "textes":
      return oui(Object.keys(a.textes).length > 0);
    case "geometrie":
      return oui(Object.keys(m.racine.faces).length > 0 || Object.keys(m.racine.occurrences).length > 0);
    default:
      return "non-evaluable";
  }
}

export interface BilanPiece {
  readonly code: string;
  readonly libelle: string;
  readonly presents: number;
  readonly evaluables: number;
  readonly attendus: readonly (AttenduPiece & { readonly etat: EtatCritere })[];
}

/** Complétude des pièces : sans fichier de règles, « non évaluée » (null). */
export function evaluerPieces(m: Modele, site: EtatSite | null): readonly BilanPiece[] | null {
  const regles = reglages(m).reglesPieces;
  if (!regles) return null;
  return regles.pieces.map((p) => {
    const attendus = p.attendus.map((x) => ({ ...x, etat: constaterCritere(m, x.critere, site) }));
    return { code: p.code, libelle: p.libelle, presents: attendus.filter((x) => x.etat === "present").length, evaluables: attendus.filter((x) => x.etat !== "non-evaluable").length, attendus };
  });
}

export type LigneSite = "rattache" | "parcelle" | "nord" | "altitude" | "point-de-base";
export type EtatLigneSite = Exclude<EtatCritere, "non-evalue">;
/** Site avant émission (PC1, PC2, PC6) : chaque ligne présente, absente, ou non évaluée (aucun site lu, valeur non saisie). */
export function controlerSite(m: Modele, site: EtatSite | null): readonly { readonly ligne: LigneSite; readonly etat: EtatLigneSite }[] {
  const r = reglages(m);
  const s = (b: boolean | undefined): EtatLigneSite => (b === undefined ? "non-evaluable" : b ? "present" : "absent");
  return [
    { ligne: "rattache", etat: s(site ? site.rattache : false) },
    { ligne: "parcelle", etat: site?.rattache ? s(site.parcelle) : "non-evaluable" },
    { ligne: "nord", etat: nordDeclare(r.emplacement, site) ? "present" : "non-evaluable" },
    { ligne: "altitude", etat: altitudeDeclaree(r.emplacement, site) ? "present" : "non-evaluable" },
    { ligne: "point-de-base", etat: s(r.pointDeBase !== undefined) },
  ];
}
