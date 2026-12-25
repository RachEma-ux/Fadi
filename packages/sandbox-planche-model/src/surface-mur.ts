/**
 * Surface d'un mur dans le métré : une seule face, prise au milieu de l'épaisseur, baies déduites. Pur : ni React, ni DOM.
 *
 * Elle vaut le volume net du mur divisé par son épaisseur, soit la moyenne de ses deux grandes faces : aux angles, la face
 * extérieure est plus longue que l'intérieure et aucun choix entre les deux n'est à deviner. Un mur en couches se mesure sur
 * toute son épaisseur, une seule fois. L'épaisseur se prend en travers du tracé du mur, jamais d'après la taille des faces :
 * un trumeau peut être plus épais que long.
 *
 * Mur dessiné : l'épaisseur et les baies viennent de sa fiche, tant que sa forme est celle qui a été posée. Mur reçu par
 * IFC : elles viennent de ce que l'import a constaté (`donnees.ifc.mur`), tant que ses faces sont celles de l'import.
 */
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import type { Mur } from "./annotations.js";
import { appliquer, composer, IDENTITE, positionsFace, videsNonPercesDe, type Contexte, type Definition, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { formeSignee } from "./murs.js";
import { empreinteFaces } from "./preuve-ouvrage.js";
import { jeuxProprietesDe } from "./proprietes-ifc.js";
import { signerGroupeMur } from "./provenance-mur.js";
import { longueursConservees } from "./qualification-baies-ifc.js";
import { coinsDesMurs, communDesMurs, recouvrementsMurs, type PaireRecouverte } from "./recouvrement-murs.js";
import { facesDisjointes, type MotifSurface } from "./surface-definition.js";
import { type Vec3, add, cross, dot, sub, v3 } from "./vecteur.js";

/** Ce que l'import d'un mur a constaté sur sa forme : surface au milieu de l'épaisseur, aire de chaque baie percée, nombre de baies sans mesure sûre. */
export interface FicheMurIfc {
  /** Empreinte des faces posées par l'import : une forme retouchée ensuite n'a plus cette fiche. */
  readonly faces: string;
  /** Des corps du mur se recouvrent : son volume et ses faces compteraient deux fois la même matière. */
  readonly superposes?: true;
  /** Ses faces penchent : il n'a pas de surface verticale à mesurer. */
  readonly incline?: true;
  /** Tracé du mur en plan, x et y à la suite, dans le repère de la définition ; absent : le fichier n'en donne pas. */
  readonly trace?: readonly number[];
  /** Sans tracé, sa forme est trop courte pour dire où est sa longueur. */
  readonly courte?: true;
  /** Le tracé du fichier est posé en travers du corps : l'un des deux est faux, rien ne dit lequel. */
  readonly contredit?: true;
  /** Surface nette (m²) ; absente : le mur n'a pas deux grandes faces planes, verticales et parallèles. */
  readonly nette?: number;
  readonly baies: readonly number[];
  readonly sansMesure: number;
  /** `IsExternal` lu dans le fichier ; absent = non précisé. */
  readonly exterieur?: boolean;
}
export interface MesureMur {
  /** Surface au milieu de l'épaisseur, toutes baies déduites (m²). */
  readonly nette: number;
  readonly baies: readonly number[];
  readonly sansMesure: number;
  readonly exterieur: boolean | null;
  /** Ce qu'il a en commun avec d'autres murs mesurés, dans la limite de `RECOUVREMENT_ADMIS` ; absent s'il n'y a rien. */
  readonly recouvert?: readonly PaireRecouverte[];
  /** Tracé en plan, dans le repère de la définition ; absent avec `sansTrace`. */
  readonly trace?: readonly number[];
  /** Le fichier reçu ne donne pas son tracé : sa longueur est déduite de sa forme. */
  readonly sansTrace?: true;
}
export interface DetailMur {
  readonly deduites: { readonly n: number; readonly surface: number };
  readonly nonDeduites: { readonly n: number; readonly surface: number };
  /** Baies déduites sans mesure sûre : le seuil ne peut pas s'y appliquer. */
  readonly sansMesure: number;
  readonly exterieur: boolean | null;
  /** Voir `MesureMur.recouvert` ; `communDesMurs` et `coinsDesMurs` comptent chaque paire une fois. */
  readonly recouvert?: readonly PaireRecouverte[];
  readonly sansTrace?: true;
}

export const estClasseMur = (classe: string | undefined): boolean => classe !== undefined && /^IfcWall/.test(classe);
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const positif = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const CLES = new Set(["faces", "nette", "baies", "sansMesure", "exterieur", "superposes", "incline", "trace", "courte", "contredit"]);
/** Points d'un tracé reçu : au-delà, il n'est pas retenu. */
const POINTS_TRACE = 1000;
const estTrace = (v: unknown): v is readonly number[] => Array.isArray(v) && v.length >= 4 && v.length <= 2 * POINTS_TRACE && v.length % 2 === 0 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** Fiche reçue (document, delta, session) : jamais crue sur parole. */
export const estFicheMurIfc = (v: unknown): v is FicheMurIfc =>
  objet(v) && Object.keys(v).every((k) => CLES.has(k)) && typeof v["faces"] === "string" && /^\d+(?:-[0-9a-f]{1,8}){2}$/.test(v["faces"])
  && (v["nette"] === undefined || positif(v["nette"])) && Array.isArray(v["baies"]) && v["baies"].every(positif)
  && Number.isSafeInteger(v["sansMesure"]) && (v["sansMesure"] as number) >= 0
  && (v["superposes"] === undefined || v["superposes"] === true) && (v["incline"] === undefined || v["incline"] === true)
  && (v["courte"] === undefined || v["courte"] === true) && (v["contredit"] === undefined || v["contredit"] === true) && (v["trace"] === undefined || estTrace(v["trace"]))
  && (v["exterieur"] === undefined || typeof v["exterieur"] === "boolean");

export const ficheMurIfc = (d: Definition | undefined): FicheMurIfc | null => {
  const f = d?.donnees?.[CLE_DONNEES_IFC]?.["mur"];
  return estFicheMurIfc(f) ? f : null;
};

/** Volume (m³) enfermé par les faces d'un objet et de ses pièces, sans échelle : somme signée, exacte pour des pièces jointives. */
export function volumeFaces(m: Modele, d: Definition): number {
  const signe = (c: Contexte, T: Matrice4): number => {
    let v = 0, origine: Vec3 | undefined;
    for (const f of Object.values(c.faces)) {
      const p = positionsFace(c, f);
      // Le contour tourne autour de la normale, les trous à l'envers, quel que soit l'ordre de leurs sommets.
      for (const [i, b] of [p.exterieur, ...p.trous].entries()) {
        const monde = b.map((q) => appliquer(T, q));
        origine ??= monde[0]!;
        v += (i ? -1 : 1) * Math.sign(aireBoucle(b, f.normale)) * cone(monde, origine);
      }
    }
    for (const x of Object.values(c.occurrences)) { const e = m.definitions[x.definition]; if (e) v += Math.abs(signe(e.contenu, composer(T, x.transformation))); }
    return v;
  };
  return Math.abs(signe(d.contenu, IDENTITE));
}
/** Volume signé entre un point et une boucle plane. */
function cone(b: readonly Vec3[], o: Vec3): number {
  let v = 0;
  const p = sub(b[0]!, o);
  for (let i = 1; i + 1 < b.length; i++) v += dot(p, cross(sub(b[i]!, o), sub(b[i + 1]!, o)));
  return v / 6;
}

const TOL_ANGLE = 1e-6, TOL_PLAN = 1e-5;
/** Un dixième de micromètre : en deçà, une précision déclarée est plus fine que les décimales des fichiers et que le calcul. */
const PRECISION_MIN = 1e-7;
/** Un millimètre par mètre : en deçà, une face est verticale, aux décimales d'un fichier près. */
const TOL_VERTICAL = 1e-3;
/** Sans tracé, un mur au moins tant de fois plus long qu'épais est mesuré d'après sa forme (choix de Fadi, écrit à l'écran). */
export const LONGUEUR_SANS_TRACE = 3;
/** Direction d'un tracé droit ; `null` s'il tourne. */
export function directionTrace(t: readonly number[]): Vec3 | null {
  let d: Vec3 | null = null;
  for (let i = 0; i + 3 < t.length; i += 2) {
    const [x, y] = [t[i + 2]! - t[i]!, t[i + 3]! - t[i + 1]!], l = Math.hypot(x, y);
    if (l < TOL_PLAN) continue;
    const u = v3(x / l, y / l, 0);
    if (d && Math.abs(d.x * u.y - d.y * u.x) > TOL_VERTICAL) return null;
    d ??= u;
  }
  return d;
}
type FaceMur = Contexte["faces"][Id];
/** Faces d'un même plan : `n` et `d` (distance signée au premier sommet lu) sont ceux de l'ensemble, `somme` son vecteur aire. */
interface PlanMur { n: Vec3; d: number; somme: Vec3; aire: number; readonly faces: FaceMur[]; readonly points: Vec3[] }
const entre = (xs: readonly number[]): readonly [number, number] => xs.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)] as const, [Infinity, -Infinity] as const);
/**
 * Pose une face dans un plan déjà vu si tous leurs sommets tiennent ensemble à `tol` près : un sommet arrondi fait tourner la normale d'une petite face,
 * jamais son écart au plan commun. Les faces viennent de la plus grande à la plus petite.
 */
function rangerFace(plans: PlanMur[], f: FaceMur, points: readonly Vec3[], somme: Vec3, aire: number, tol: number): void {
  const tient = (n: Vec3, ps: readonly Vec3[]) => { const [a, b] = entre(ps.map((p) => dot(n, p))); return b - a <= 2 * tol ? (a + b) / 2 : null; };
  for (const p of plans) {
    if (dot(p.n, somme) <= 0) continue;
    if (!points.every((q) => Math.abs(dot(p.n, q) - p.d) <= tol)) {
      // Le plan de la première face peut être le moins bien posé : essai avec la normale de l'ensemble.
      if (points.some((q) => Math.abs(dot(p.n, q) - p.d) > 1000 * tol)) continue;
      const v = add(p.somme, somme), l = Math.hypot(v.x, v.y, v.z), n = v3(v.x / l, v.y / l, v.z / l), d = tient(n, [...p.points, ...points]);
      if (d === null) continue;
      p.n = n; p.d = d;
    }
    p.somme = add(p.somme, somme); p.aire += aire; p.faces.push(f); p.points.push(...points);
    return;
  }
  const l = Math.hypot(somme.x, somme.y, somme.z), n = l > 0 ? v3(somme.x / l, somme.y / l, somme.z / l) : f.normale, [a, b] = entre(points.map((q) => dot(n, q)));
  plans.push({ n, d: (a + b) / 2, somme, aire, faces: [f], points: [...points] });
}
/** Surface au milieu de l'épaisseur, longueur moyenne des deux grandes faces et épaisseur. */
export interface MesureFaces { readonly surface: number; readonly longueur: number; readonly epaisseur: number }
/**
 * Mesure d'un mur d'après ses faces : les deux plans verticaux qui suivent son tracé, parallèles et opposés. Sans tracé (`null`), ses deux plus grands
 * plans, si sa longueur vaut au moins `LONGUEUR_SANS_TRACE` fois l'épaisseur ; sinon « trace-absente ». `null` si une autre face leur est parallèle (niche,
 * ressaut, second pan) ou si leur moyenne n'est pas la surface au milieu (mur courbe) ; « corps-superposes » si les faces d'un de ces plans se recouvrent ;
 * « mur-incline » si les faces en pente, vues de côté, pèsent face à ces plans : d'un mur penché, il ne resterait que les deux bouts. Le dessus d'un pignon,
 * bien plus petit que ses faces, passe. `precision` (m) : celle que déclare le fichier ; des faces ne sont réunies dans un plan qu'à cette distance.
 */
export function mesureDesFaces(c: Contexte, volume: number | null, direction: Vec3 | null, precision = TOL_PLAN): MesureFaces | "corps-superposes" | "mur-incline" | "trace-absente" | null {
  const plans: PlanMur[] = [], tol = Math.max(precision, PRECISION_MIN);
  let origine: Vec3 | undefined, penchees = 0;
  const lues = Object.values(c.faces).flatMap((f) => {
    if (Math.abs(f.normale.z) > 1 - TOL_ANGLE) return [];
    const { exterieur, trous } = positionsFace(c, f), o = (origine ??= exterieur[0]!);
    const aire = [exterieur, ...trous].reduce((s, b, i) => s + (i ? -1 : 1) * Math.abs(aireBoucle(b, f.normale)), 0);
    const v = vecteurAire(exterieur), sens = dot(v, f.normale) < 0 ? -1 : 1;
    return [{ f, aire, points: exterieur.map((p) => sub(p, o)), somme: v3(v.x * sens, v.y * sens, v.z * sens) }];
  }).sort((a, b) => b.aire - a.aire);
  for (const { f, aire, points, somme } of lues) {
    const z = Math.abs(f.normale.z);
    if (z > TOL_VERTICAL) penchees += aire * Math.sqrt(1 - z * z);
    else rangerFace(plans, f, points, somme, aire, tol);
  }
  const a = plans.filter((p) => !direction || Math.abs(dot(p.n, direction)) <= TOL_VERTICAL).reduce<PlanMur | null>((x, p) => (x && x.aire >= p.aire ? x : p), null);
  if (penchees > (a?.aire ?? 0) / 2) return "mur-incline";
  if (!a) return null;
  const paralleles = plans.filter((p) => p !== a && Math.abs(dot(p.n, a.n)) > 1 - TOL_ANGLE);
  const b = paralleles[0];
  if (!b || paralleles.length !== 1 || dot(a.n, b.n) > 0) return null;
  if (!facesDisjointes(c, a.faces, IDENTITE) || !facesDisjointes(c, b.faces, IDENTITE)) return "corps-superposes";
  if (!positif(volume)) return null;
  const e = a.d + b.d;
  const moyenne = (a.aire + b.aire) / 2;
  if (e <= TOL_PLAN || Math.abs(volume / e - moyenne) > 0.01 * moyenne) return null;
  const etendue = (ps: readonly Vec3[]) => { const [x, y] = entre(ps.map((p) => p.y * a.n.x - p.x * a.n.y)); return y - x; };
  if (!direction && etendue([...a.points, ...b.points]) < LONGUEUR_SANS_TRACE * e - TOL_PLAN) return "trace-absente";
  return { surface: volume / e, longueur: (etendue(a.points) + etendue(b.points)) / 2, epaisseur: e };
}
/** Longueur en plan d'un tracé. */
const longueurTrace = (t: readonly number[]): number => { let l = 0; for (let i = 0; i + 3 < t.length; i += 2) l += Math.hypot(t[i + 2]! - t[i]!, t[i + 3]! - t[i + 1]!); return l; };
/** Direction du plus long bord horizontal : la longueur d'un mur sans tracé, au moins `LONGUEUR_SANS_TRACE` fois plus long qu'épais. */
function directionPlusLongue(c: Contexte): Vec3 | null {
  let long = 0, d: Vec3 | null = null;
  for (const f of Object.values(c.faces)) {
    const b = positionsFace(c, f).exterieur;
    for (let i = 0; i < b.length; i++) {
      const u = sub(b[(i + 1) % b.length]!, b[i]!), l = Math.hypot(u.x, u.y);
      if (Math.abs(u.z) <= TOL_PLAN && l > long) { long = l; d = u; }
    }
  }
  return d;
}
/** Somme des aires des faces verticales (m²). */
const airesVerticales = (c: Contexte): number => Object.values(c.faces).filter((f) => Math.abs(f.normale.z) <= TOL_VERTICAL).reduce((s, f) => {
  const { exterieur, trous } = positionsFace(c, f);
  return s + [exterieur, ...trous].reduce((t, b, i) => t + (i ? -1 : 1) * Math.abs(aireBoucle(b, f.normale)), 0);
}, 0);
/** Aire signée d'une boucle plane, vue le long de `n`. */
const aireBoucle = (b: readonly Vec3[], n: Vec3): number => dot(vecteurAire(b), n);
/** Vecteur aire d'une boucle : sa direction est la normale que donnent tous ses sommets, pas trois d'entre eux. */
function vecteurAire(b: readonly Vec3[]): Vec3 {
  const o = b[0]!;
  let s = v3(0, 0, 0);
  for (let i = 1; i + 1 < b.length; i++) s = add(s, cross(sub(b[i]!, o), sub(b[i + 1]!, o)));
  return v3(s.x / 2, s.y / 2, s.z / 2);
}

/** `Pset_WallCommon.IsExternal` posé dans la Planche ou lu ; `null` = non précisé, jamais supposé. */
export function murExterieur(m: Modele, definition: Id): boolean | null {
  const v = jeuxProprietesDe(m, definition).find((j) => j.nom.toLowerCase() === "pset_wallcommon")
    ?.proprietes.find((p) => p.nom.toLowerCase() === "isexternal")?.valeur;
  return typeof v === "boolean" ? v : (ficheMurIfc(m.definitions[definition])?.exterieur ?? null);
}

/** Jeu écrit par nos exports sur un mur mesuré : sa surface, et de quoi vérifier que le corps lu est bien celui-là. */
export const JEU_MUR = "Fadi_Mur";
export interface MurDeclare { readonly surface: number; readonly volume: number; readonly baies: readonly number[]; readonly sansMesure: number }
/** Écart admis entre la surface déclarée et celle des faces relues : au micromètre, 0,02 mm d'épaisseur pèse déjà 0,01 %. Le volume prouve le corps. */
const TOL_DECLAREE = 1e-3;
/** Le corps lu est celui qui a été écrit : même volume, aux décimales du fichier près. */
export const memeVolume = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-5 * Math.max(a, b) + 1e-6;

/** Fin d'import d'un mur : ce que sa forme permet de dire. `retires` : volume ôté par chaque baie, `null` si inconnu. */
export function constaterMur(m: Modele, d: Definition, lu: { readonly retires: readonly (number | null)[]; readonly exterieur?: boolean; readonly declare?: MurDeclare; readonly trace?: readonly number[]; readonly precision?: number }): FicheMurIfc {
  const trace = estTrace(lu.trace) ? lu.trace : null, direction = trace && directionTrace(trace);
  const base = { faces: empreinteFaces(d.contenu), ...(trace ? { trace } : {}), ...(lu.exterieur === undefined ? {} : { exterieur: lu.exterieur }) };
  const volume = volumeFaces(m, d), arrondi = (x: number) => Math.round(x * 1e6) / 1e6;
  // Un tracé qui tourne n'a pas une seule paire de faces : seule la surface déclarée par nos exports peut l'évaluer.
  const f = trace && !direction ? null : mesureDesFaces(d.contenu, volume, direction, lu.precision), s = typeof f === "object" && f ? f.surface : f;
  if (s === "mur-incline") return { ...base, incline: true, baies: [], sansMesure: lu.retires.length };
  // Une surface déclarée ne vaut que si le corps lu la permet : celle de ses deux grandes faces, sinon la moitié de ses faces verticales au plus.
  if (lu.declare && (trace || typeof s === "number") && memeVolume(volume, lu.declare.volume)) {
    const { surface, baies, sansMesure } = lu.declare;
    if (typeof s === "number" ? Math.abs(surface - s) <= TOL_DECLAREE * s : surface <= airesVerticales(d.contenu) / 2 * (1 + 1e-4)) return { ...base, nette: surface, baies, sansMesure };
  }
  if (s === "corps-superposes") return { ...base, superposes: true, baies: [], sansMesure: lu.retires.length };
  if (s === "trace-absente") return { ...base, courte: true, baies: [], sansMesure: lu.retires.length };
  if (s === null) return { ...base, baies: [], sansMesure: lu.retires.length };
  // Un tracé dont la longueur ressemble plus à l'épaisseur du corps qu'à sa longueur est posé en travers.
  if (trace && typeof f === "object" && f) {
    const l = longueurTrace(trace);
    if (Math.abs(l - f.longueur) > Math.abs(l - f.epaisseur) + TOL_PLAN) return { ...base, contredit: true, baies: [], sansMesure: lu.retires.length };
  }
  const epaisseur = volume / s;
  const baies = lu.retires.flatMap((v) => (v !== null && v / epaisseur > 1e-4 ? [arrondi(v / epaisseur)] : []));
  // Un trou de la grande face qu'aucune ouverture n'explique est une baie sans mesure sûre.
  const trous = Math.max(0, ...Object.values(d.contenu.faces).filter((f) => Math.abs(f.normale.z) <= TOL_VERTICAL).map((f) => f.trous.length));
  return { ...base, nette: Math.round(s * 1e9) / 1e9, baies, sansMesure: Math.max(lu.retires.length - baies.length, trous - baies.length) };
}

/** Lecteur des murs d'un modèle, dessinés ou reçus : leur mesure, ou le motif qui empêche de la donner. */
export function lecteurMurs(m: Modele): (o: Occurrence, W: Matrice4) => MesureMur | MotifSurface {
  let poses: Map<Id, { readonly mur: Mur; readonly occurrence: Occurrence }> | undefined;
  // Une copie partage la définition du mur posé sans sa fiche : elle a la même forme que lui.
  const lirePoses = () => {
    const parOccurrence = new Map(Object.values(m.annotations?.murs ?? {}).map((w) => [w.occurrence, w]));
    const r = new Map<Id, { readonly mur: Mur; readonly occurrence: Occurrence }>();
    if (parOccurrence.size) for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)])
      for (const x of Object.values(c.occurrences)) { const mur = parOccurrence.get(x.id); if (mur) r.set(x.definition, { mur, occurrence: x }); }
    return r;
  };
  const lirePosesUneFois = () => (poses ??= lirePoses());
  // Forme d'un mur posé : jugée une fois, quel que soit le nombre de copies.
  const juges = new Map<Id, MotifSurface | null>();
  const juger = (mur: Mur, o: Occurrence, d: Definition): MotifSurface | null =>
    formeSignee(signerGroupeMur(m, o, d, 0)) !== formeSignee(mur.signature) ? "geometrie-modifiee" : null;
  /** Le mur pour lui-même, sans regarder ses voisins. */
  const seul = (o: Occurrence, W: Matrice4): MesureMur | MotifSurface => {
    const d = m.definitions[o.definition];
    if (!d) return "definition-absente";
    const pose = lirePosesUneFois().get(o.definition);
    if (pose) {
      let motif = juges.get(o.definition);
      if (motif === undefined) juges.set(o.definition, motif = juger(pose.mur, pose.occurrence, d));
      if (motif) return motif;
      if (!longueursConservees(IDENTITE, W)) return "geometrie-modifiee";
      if (!resteVertical(W)) return "mur-incline";
      const { epaisseur, baies = [], axe, ferme } = pose.mur;
      return { nette: volumeFaces(m, d) / epaisseur, baies: baies.map((b) => b.largeur * b.hauteur), sansMesure: 0, exterieur: murExterieur(m, d.id), trace: (ferme ? [...axe, axe[0]!] : axe).flatMap((p) => [p.x, p.y]) };
    }
    if (!estClasseMur(o.ifc?.classe)) return "definition-absente";
    const f = ficheMurIfc(d);
    if (!f || videsNonPercesDe(o, d)) return "vides-non-lus";
    if (f.faces !== empreinteFaces(d.contenu) || Object.keys(d.contenu.occurrences).length || !longueursConservees(IDENTITE, W)) return "geometrie-modifiee";
    if (f.superposes) return "corps-superposes";
    if (f.incline || !resteVertical(W)) return "mur-incline";
    if (f.courte) return "trace-absente";
    if (f.contredit) return "trace-contredite";
    if (f.nette === undefined) return "mur-non-plan";
    return { nette: f.nette, baies: f.baies, sansMesure: f.sansMesure, exterieur: murExterieur(m, d.id), ...(f.trace ? { trace: f.trace } : { sansTrace: true as const }) };
  };
  let recouvrements: ReturnType<typeof recouvrementsMurs> | undefined;
  return (o, W) => {
    const mesure = seul(o, W);
    if (typeof mesure === "string") return mesure;
    recouvrements ??= recouvrementsMurs(m, (x, T) => {
      if (!lirePosesUneFois().has(x.definition) && !estClasseMur(x.ifc?.classe)) return null;
      const s = seul(x, T);
      if (typeof s === "string") return null;
      const d = m.definitions[x.definition]!, long = s.trace ? directionTrace(s.trace) : directionPlusLongue(d.contenu);
      const u = long && sub(appliquer(T, long), appliquer(T, v3(0, 0, 0))), l = u && Math.hypot(u.x, u.y);
      return { nette: s.nette, epaisseur: volumeFaces(m, d) / s.nette, direction: u && l ? v3(u.x / l, u.y / l, 0) : null };
    });
    const commun = recouvrements(o.id, W);
    return commun === "trop" ? "murs-superposes" : commun.length ? { ...mesure, nette: commun.reduce((s, p) => s - (p.retrait ?? 0), mesure.nette), recouvert: commun } : mesure;
  };
}
/** Surface du mur pris seul, ses coins communs rendus : ce qu'un fichier déclare, pour que le coin ne soit retiré qu'une fois à la relecture. */
export const surfaceSeule = (f: MesureMur): number => (f.recouvert ?? []).reduce((s, p) => s + (p.retrait ?? 0), f.nette);
/** Le haut du mur reste en haut (ou en bas, en miroir) : un mur couché ou penché après coup n'est plus vertical. */
const resteVertical = (W: Matrice4): boolean => {
  const z = sub(appliquer(W, v3(0, 0, 1)), appliquer(W, v3(0, 0, 0)));
  return Math.hypot(z.x, z.y) <= TOL_VERTICAL * Math.abs(z.z);
};
/** Centimètre carré : l'écart entre une baie de 2 m² saisie et la même, mesurée dans un fichier reçu. */
const auCm2 = (x: number): number => Math.round(x * 1e4);
/** Surface retenue : une baie plus petite que le seuil n'est pas déduite ; sans seuil, toutes le sont. */
export function surfaceMur(f: MesureMur, seuil: number | null): { readonly surface: number; readonly detail: DetailMur } {
  const petites = seuil === null ? [] : f.baies.filter((b) => auCm2(b) < auCm2(seuil));
  const somme = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
  const nonDeduites = { n: petites.length, surface: somme(petites) };
  return {
    surface: f.nette + nonDeduites.surface,
    detail: {
      deduites: { n: f.baies.length - petites.length + f.sansMesure, surface: somme(f.baies) - nonDeduites.surface },
      nonDeduites, sansMesure: f.sansMesure, exterieur: f.exterieur, ...(f.recouvert ? { recouvert: f.recouvert } : {}), ...(f.sansTrace ? { sansTrace: true as const } : {}),
    },
  };
}

export interface PartMurs { readonly n: number; readonly surface: number }
/** Ce que dit un groupe de murs : combien sont évalués, leurs baies, leur côté, et pourquoi les autres ne le sont pas. */
export interface BilanMurs {
  readonly evalues: number;
  readonly surface: number;
  readonly deduites: PartMurs;
  readonly nonDeduites: PartMurs;
  readonly sansMesure: number;
  readonly exterieurs: PartMurs;
  readonly interieurs: PartMurs;
  readonly nonPrecises: PartMurs;
  /** Murs gardés malgré une partie commune, et cette partie ; `hors` : l'autre mur d'une paire n'est pas dans la liste. */
  readonly recouverts: PartMurs & { readonly hors?: true };
  /** Murs qui partagent un coin compté une seule fois, et surface de ces coins ; déjà retirée des surfaces. */
  readonly coins: PartMurs;
  /** Murs évalués dont la longueur est déduite de la forme, faute de tracé dans le fichier. */
  readonly sansTrace: number;
  readonly nonEvalues: readonly { readonly motif: MotifSurface; readonly n: number }[];
}
/** Bilan des murs d'une liste de surfaces ; `null` s'il n'y en a aucun. */
export function bilanMurs(objets: readonly { readonly quantite: number | null; readonly motif?: string; readonly mur?: DetailMur | null }[]): BilanMurs | null {
  const murs = objets.filter((o) => o.mur !== undefined);
  if (!murs.length) return null;
  const evalues = murs.flatMap((o) => (o.mur && o.quantite !== null ? [{ surface: o.quantite, mur: o.mur }] : []));
  const part = (xs: readonly PartMurs[]): PartMurs => ({ n: xs.reduce((s, x) => s + x.n, 0), surface: xs.reduce((s, x) => s + x.surface, 0) });
  const cote = (v: boolean | null) => part(evalues.filter((x) => x.mur.exterieur === v).map((x) => ({ n: 1, surface: x.surface })));
  const motifs = new Map<MotifSurface, number>();
  for (const o of murs) {
    if (o.quantite !== null) continue;
    // Un mur sans surface porte toujours un motif de `lecteurMurs`.
    const motif = (o.motif ?? "definition-absente") as MotifSurface;
    motifs.set(motif, (motifs.get(motif) ?? 0) + 1);
  }
  return {
    evalues: evalues.length, surface: evalues.reduce((s, x) => s + x.surface, 0),
    deduites: part(evalues.map((x) => x.mur.deduites)), nonDeduites: part(evalues.map((x) => x.mur.nonDeduites)),
    sansMesure: evalues.reduce((s, x) => s + x.mur.sansMesure, 0),
    exterieurs: cote(true), interieurs: cote(false), nonPrecises: cote(null),
    recouverts: communDesMurs(evalues.map((x) => x.mur.recouvert)), coins: coinsDesMurs(evalues.map((x) => x.mur.recouvert)), sansTrace: evalues.filter((x) => x.mur.sansTrace).length,
    nonEvalues: [...motifs].map(([motif, n]) => ({ motif, n })),
  };
}
