/**
 * Métrés de la Planche (famille F11, lots 0 et 1 ; maquettes `analyses/familles/F11-Metres/maquettes/f11-lots-0-1-*.png`,
 * point 41 validé par le maître d'ouvrage le 29.11.2026). Pur : ni React, ni DOM.
 *
 * Socle commun à tous les métrés : la géométrie est parcourue **en coordonnées du monde**, groupes et composants
 * imbriqués compris, transformations (et mises à l'échelle) composées depuis la racine. Rien n'est lu dans les
 * coordonnées locales d'une définition : une table mise à l'échelle 2 compte quatre fois sa surface.
 *
 * - Arêtes : longueur totale de toutes les arêtes.
 * - Faces : surface nette (trous déduits), nombre de faces.
 * - Volume : un contexte dont les faces forment un solide fermé (chaque arête bordée par exactement deux faces, comme
 *   `estSolide`) donne son volume, même si certaines regardent à l'envers : l'orientation est rétablie de proche en
 *   proche, et le volume n'est pas évalué quand elle ne peut pas l'être ; un contexte sans face ne compte que ses objets imbriqués ; sinon le volume est
 *   « non évalué » avec son motif, jamais zéro, jamais supposé.
 * - Un composant posé plusieurs fois tient **une ligne par définition**, avec son nombre (décision du 29.11) ; un
 *   groupe aussi (une définition par groupe). La géométrie nue choisie forme sa propre ligne.
 * - Le total des volumes est **partiel et annoncé** : il additionne les objets évalués et nomme ceux qui ne le sont pas.
 *
 * Le même parcours sert au menu Aire (Sélection, Balise, Matériau) : `aireMetree`.
 */
import { definitionsNativesMurs } from "./provenance-mur.js";
import { estClasseMur } from "./surface-mur.js";
import { lecteurSurfaces, type SupportFaces, type SurfaceDefinie } from "./surface-definition.js";
import { preparerEmpreinte } from "./qualification-baies-ifc.js";
import { type Contexte, type Definition, type Face, type Id, type IdentiteIfc, type Matrice4, type Modele, IDENTITE, appliquer, composer, matriceChemin, newell, positionsFace, videsNonPercesDe } from "./geometrie-libre.js";
import { coquesEloignees, triangulerCoque, type CoqueTriangulee } from "./separation-coques.js";
import { type Vec3, dot, len, sub, v3 } from "./vecteur.js";

/** Profondeur d'imbrication parcourue au plus (garde, comme le débit). */
const PROFONDEUR_MAX = 32;

/** F23.2 : garde de calcul des métrés demandés par un agent, en unités de parcours. */
export const BUDGET_METRE_AGENT = 100_000;
type MotifMetreBorne = "budget_metres_depasse" | "profondeur_metres_depassee";
/** F11.4 : garde du métré classé calculé à l'écran, environ cinq fois P. 118 complet. */
export const BUDGET_METRE_CLASSE = 1_000_000;
type BudgetMetre = { unites: number; readonly limite?: number };
const EPUISE = Symbol("budget des métrés");
const PROFOND = Symbol("profondeur des métrés");
function engager(budget: BudgetMetre, unites: number): void {
  if (unites > (budget.limite ?? BUDGET_METRE_AGENT) - budget.unites) throw EPUISE;
  budget.unites += unites;
}


export type GenreLigneMetre = "groupe" | "composant" | "geometrie";
/** Motif d'un volume non évalué : faces qui ne ferment pas un solide, qu'aucune orientation n'accorde, ou coques imbriquées. */
export type MotifVolume = "non-solide" | "orientation-incoherente" | "relation-coques-non-qualifiee";

export interface GrandeursMetre {
  /** Longueur totale des arêtes (m). */
  readonly aretes: number;
  /** Surface nette des faces (m²). */
  readonly faces: number;
  readonly nombreFaces: number;
  /** Volume (m³) ; `null` = non évalué. */
  readonly volume: number | null;
  readonly motifVolume: MotifVolume | null;
}

export interface LigneMetre extends GrandeursMetre {
  /** Clé stable : identifiant de la définition, ou « geometrie ». */
  readonly cle: string;
  readonly genre: GenreLigneMetre;
  readonly nom: string;
  /** Occurrences de la portée qui forment la ligne (vide pour la géométrie nue). */
  readonly occurrences: readonly Id[];
  /** Nombre d'objets (occurrences) ; 1 pour la géométrie nue. */
  readonly nombre: number;
}

export interface TotalMetre {
  readonly nombre: number;
  readonly aretes: number;
  readonly faces: number;
  readonly nombreFaces: number;
  /** Somme des volumes évalués ; `null` si aucun ne l'est. */
  readonly volume: number | null;
  /** Objets dont le volume compte dans le total, sur `nombre`. */
  readonly volumesEvalues: number;
  /** Noms des lignes dont le volume n'est pas évalué (hors du total). */
  readonly nonEvalues: readonly string[];
}

export interface Metre {
  readonly lignes: readonly LigneMetre[];
  readonly total: TotalMetre;
  /** Boîte englobante du monde (axes x, y, z) ; `null` si rien n'est mesuré. */
  readonly encombrement: { readonly min: Vec3; readonly max: Vec3 } | null;
}

export type PorteeMetre = { readonly portee: "tout" } | { readonly portee: "selection"; readonly ids: readonly Id[]; readonly chemin?: readonly Id[] };

// ———————————————————————————————————————————————————————————— Parcours du monde

interface Accumulateur {
  aretes: number;
  faces: number;
  nombreFaces: number;
  volume: number | null;
  orientationIncoherente?: boolean;
  relationCoquesNonQualifiee?: boolean;
  min: Vec3 | null;
  max: Vec3 | null;
}
const vide = (): Accumulateur => ({ aretes: 0, faces: 0, nombreFaces: 0, volume: 0, min: null, max: null });

function etendre(a: Accumulateur, p: Vec3): void {
  a.min = a.min ? v3(Math.min(a.min.x, p.x), Math.min(a.min.y, p.y), Math.min(a.min.z, p.z)) : p;
  a.max = a.max ? v3(Math.max(a.max.x, p.x), Math.max(a.max.y, p.y), Math.max(a.max.z, p.z)) : p;
}

const cleArete = (a: Id, b: Id): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** Partie linéaire de W : une différence de positions ne reçoit pas la translation. */
const ecartMonde = (W: Matrice4, d: Vec3): Vec3 => v3(
  (W[0] ?? 0) * d.x + (W[1] ?? 0) * d.y + (W[2] ?? 0) * d.z,
  (W[4] ?? 0) * d.x + (W[5] ?? 0) * d.y + (W[6] ?? 0) * d.z,
  (W[8] ?? 0) * d.x + (W[9] ?? 0) * d.y + (W[10] ?? 0) * d.z,
);
const normaleBoucle = (pts: readonly Vec3[], W: Matrice4): Vec3 => {
  const origine = pts[0];
  return origine ? newell(pts.map((p) => ecartMonde(W, sub(p, origine)))) : v3(0, 0, 0);
};
const aireBoucle = (pts: readonly Vec3[], W: Matrice4): number => len(normaleBoucle(pts, W)) / 2;

/** Surface nette d'une face dans le repère `W` (positions transformées : l'échelle est comprise). */
export function aireFaceMonde(c: Contexte, f: Face, W: Matrice4): number {
  const p = positionsFace(c, f);
  return aireBoucle(p.exterieur, W) - p.trous.reduce((s, t) => s + aireBoucle(t, W), 0);
}

/** Les faces du contexte ferment-elles un solide (règle de `estSolide`, appliquée aux seules faces et arêtes du contexte) ? */
function facesFermees(c: Contexte): boolean {
  if (Object.keys(c.faces).length === 0) return false;
  const usages = new Map<string, number>();
  for (const f of Object.values(c.faces)) {
    for (const b of [f.exterieur, ...f.trous]) {
      for (let i = 0; i < b.length; i++) {
        const k = cleArete(b[i] as Id, b[(i + 1) % b.length] as Id);
        usages.set(k, (usages.get(k) ?? 0) + 1);
      }
    }
  }
  for (const a of Object.values(c.aretes)) if (usages.get(cleArete(a.a, a.b)) !== 2) return false;
  return true;
}

/** Une coque et les faces à retourner pour que toutes regardent du même côté. */
interface Coque { readonly faces: readonly Face[]; readonly retournees: ReadonlySet<Id> }
/**
 * Coques connexes par arêtes, orientation rétablie de proche en proche : deux faces voisines parcourent leur arête
 * commune en sens opposés, sinon l'une des deux est à l'envers. `null` quand aucune orientation ne convient à toutes.
 */
function coquesOrientees(c: Contexte): Coque[] | null {
  const usages = new Map<string, { face: Id; depart: Id; ferme: boolean }>();
  const voisins = new Map<Id, { face: Id; oppose: boolean }[]>();
  for (const f of Object.values(c.faces)) {
    voisins.set(f.id, []);
    const normale = newell(f.exterieur.map(id => c.sommets[id]!.position));
    for (const b of [f.exterieur, ...f.trous]) {
      if (b.length < 3) return null;
      // Le trou retranche son aire : sa frontière induite a le sens inverse
      // de l'extérieur, indépendamment de l'orientation du stockage natif.
      const inverser = b !== f.exterieur && dot(newell(b.map(id => c.sommets[id]!.position)), normale) > 0;
      for (let i = 0; i < b.length; i++) {
        const a = b[i]!, z = b[(i + 1) % b.length]!;
        const [depart, arrivee] = inverser ? [z, a] : [a, z];
        if (depart === arrivee) return null;
        const cle = cleArete(depart, arrivee), usage = usages.get(cle);
        if (!usage) usages.set(cle, { face: f.id, depart, ferme: false });
        else {
          const oppose = usage.depart !== depart;
          // Une face qui longe deux fois la même arête (fente) la parcourt dans les deux sens, ou ne borde rien.
          if (usage.ferme || (usage.face === f.id && !oppose)) return null;
          usage.ferme = true;
          if (usage.face === f.id) continue;
          voisins.get(f.id)!.push({ face: usage.face, oppose });
          voisins.get(usage.face)!.push({ face: f.id, oppose });
        }
      }
    }
  }
  for (const u of usages.values()) if (!u.ferme) return null;
  const retournee = new Map<Id, boolean>(), coques: Coque[] = [];
  for (const id of voisins.keys()) {
    if (retournee.has(id)) continue;
    const faces: Face[] = [], pile = [id];
    retournee.set(id, false);
    while (pile.length) {
      const f = pile.pop()!;
      faces.push(c.faces[f]!);
      for (const v of voisins.get(f)!) {
        const attendue = retournee.get(f)! === v.oppose;
        const connue = retournee.get(v.face);
        if (connue === undefined) {
          retournee.set(v.face, attendue);
          pile.push(v.face);
        } else if (connue !== attendue) return null;
      }
    }
    coques.push({ faces, retournees: new Set(faces.filter(f => retournee.get(f.id)).map(f => f.id)) });
  }
  return coques;
}

/** Volume signé ; un repère commun de coque élimine l'effet d'une grande translation géographique. */
function volumeSigne(c: Contexte, W: Matrice4, { faces, retournees }: Coque): number {
  let v = 0;
  let origine: Vec3 | undefined;
  for (const f of faces) {
    const p = positionsFace(c, f);
    const premier = p.exterieur[0];
    if (!premier) continue;
    origine ??= premier;
    const n = normaleBoucle(p.exterieur, W);
    const ln = len(n);
    if (ln === 0) continue;
    const u = v3(n.x / ln, n.y / ln, n.z / ln);
    const aire = ln / 2 - p.trous.reduce((s, t) => s + aireBoucle(t, W), 0);
    v += ((retournees.has(f.id) ? -1 : 1) * dot(u, ecartMonde(W, sub(premier, origine))) * aire) / 3;
  }
  return v;
}

/** Contact entre deux coques : en deçà (m), leurs faces se touchent sans se traverser. */
const CONTACT_COQUES = 1e-6;
/** Borne technique : au-delà, la relation entre les coques n'est pas jugée. */
const PAS_COQUES = 2e7;
/** Le plan d'une face de l'une ou de l'autre laisse-t-il chaque coque de son côté ? Preuve suffisante, jamais nécessaire. */
function planEntre(c: Contexte, a: Coque, b: Coque, pas: (n: number) => boolean): boolean {
  const sommets = ({ faces }: Coque) => [...new Set(faces.flatMap(f => f.exterieur))].map(id => c.sommets[id]!.position);
  const [pa, pb] = [sommets(a), sommets(b)];
  return [...a.faces, ...b.faces].some(f => {
    if (!pas(pa.length + pb.length)) return false;
    const o = c.sommets[f.exterieur[0]!]!.position;
    const bornes = (pts: readonly Vec3[]) => pts.reduce(([x, y], p) => { const d = dot(f.normale, sub(p, o)); return [Math.min(x, d), Math.max(y, d)] as const; }, [Infinity, -Infinity] as const);
    const [x, y] = [bornes(pa), bornes(pb)];
    return x[1] <= y[0] + CONTACT_COQUES || y[1] <= x[0] + CONTACT_COQUES;
  });
}
/** Des coques séparées deux à deux, par un plan ou parce qu'elles sont à l'écart, n'ont ni matière commune ni cavité : leurs volumes s'ajoutent. */
function coquesSeparees(c: Contexte, coques: readonly Coque[]): boolean {
  if (coques.length < 2) return true;
  const bornes = coques.map((coque) => {
    const { faces } = coque;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const f of faces) for (const b of [f.exterieur, ...f.trous]) for (const id of b) {
      const { x, y, z } = c.sommets[id]!.position;
      [x, y, z].forEach((v, i) => { min[i] = Math.min(min[i]!, v); max[i] = Math.max(max[i]!, v); });
    }
    return { min, max, coque };
  }).sort((a, b) => a.min[0]! - b.min[0]!);
  let reste = PAS_COQUES;
  const pas = (n: number) => (reste -= n) > 0;
  const triangulees = new Map<Coque, CoqueTriangulee | null>();
  const trianguler = (q: Coque): CoqueTriangulee | null => {
    let t = triangulees.get(q);
    if (t === undefined) triangulees.set(q, t = triangulerCoque(q.faces.map((face) => ({ face, ...positionsFace(c, face), retournee: q.retournees.has(face.id) }))));
    return t;
  };
  const eloignees = (a: Coque, b: Coque): boolean => { const x = trianguler(a), y = trianguler(b); return x !== null && y !== null && coquesEloignees(x, y, CONTACT_COQUES, pas); };
  for (const [i, a] of bornes.entries()) for (let j = i + 1; j < bornes.length; j++) {
    const b = bornes[j]!;
    if (!pas(1)) return false;
    if (b.min[0]! >= a.max[0]!) break;
    if ([1, 2].every(k => a.max[k]! > b.min[k]! && b.max[k]! > a.min[k]!) && !planEntre(c, a.coque, b.coque, pas) && !eloignees(a.coque, b.coque)) return false;
  }
  return true;
}

type MotifCoques = "orientation-incoherente" | "relation-coques-non-qualifiee";
/** Ce qui ne dépend pas de la pose : fermeture, coques et leur relation. Un contenu n'est jamais modifié sur place. */
const coquesLues = new WeakMap<Contexte, readonly Coque[] | "non-solide" | MotifCoques>();
function lireCoques(c: Contexte): readonly Coque[] | "non-solide" | MotifCoques {
  let r = coquesLues.get(c);
  if (r === undefined) {
    r = !facesFermees(c) ? "non-solide" : coquesOrientees(c) ?? "orientation-incoherente";
    // Une cavité, une inclusion ou une superposition demanderait une preuve de plus : aucune somme n'est tentée.
    if (typeof r !== "string" && !coquesSeparees(c, r)) r = "relation-coques-non-qualifiee";
    coquesLues.set(c, r);
  }
  return r;
}
/** Volume des faces d'un contexte (m³), quelle que soit l'orientation enregistrée de chacune, ou ce qui empêche de l'évaluer. */
function volumeCoques(c: Contexte, W: Matrice4): number | "non-solide" | MotifCoques {
  const coques = lireCoques(c);
  if (typeof coques === "string") return coques;
  const volumes = coques.map(x => Math.abs(volumeSigne(c, W, x)));
  return volumes.some(v => !Number.isFinite(v) || v === 0) ? "orientation-incoherente" : volumes.reduce((total, v) => total + v, 0);
}

/** Ajoute à `a` une arête, une face (choisies une à une dans un contexte). */
function ajouterArete(a: Accumulateur, c: Contexte, id: Id, W: Matrice4): void {
  const e = c.aretes[id];
  if (!e) return;
  const pa = c.sommets[e.a]?.position;
  const pb = c.sommets[e.b]?.position;
  if (!pa || !pb) return;
  const A = appliquer(W, pa);
  const B = appliquer(W, pb);
  a.aretes += len(ecartMonde(W, sub(pb, pa)));
  etendre(a, A);
  etendre(a, B);
}
function ajouterFace(a: Accumulateur, c: Contexte, f: Face, W: Matrice4): void {
  a.faces += aireFaceMonde(c, f, W);
  a.nombreFaces += 1;
  for (const id of f.exterieur) {
    const p = c.sommets[id]?.position;
    if (p) etendre(a, appliquer(W, p));
  }
}

/** Une unité par arête, face et boucle, puis une par sommet de chaque boucle (trous inclus). */
function mesurerGeometrie(c: Contexte, W: Matrice4, a: Accumulateur, budget?: BudgetMetre): boolean {
  let present = false;
  let faces = false;
  for (const id in c.aretes) {
    if (!Object.hasOwn(c.aretes, id)) continue;
    if (budget) engager(budget, 1);
    ajouterArete(a, c, id, W);
    present = true;
  }
  for (const id in c.faces) {
    if (!Object.hasOwn(c.faces, id)) continue;
    const f = c.faces[id]!;
    if (budget) {
      engager(budget, 2 + f.exterieur.length);
      for (const trou of f.trous) engager(budget, 1 + trou.length);
    }
    ajouterFace(a, c, f, W);
    present = true;
    faces = true;
  }
  // Fermeture et volume ne repassent que sur les arêtes et les boucles déjà comptées, sans expansion.
  if (a.volume !== null && faces) {
    const v = volumeCoques(c, W);
    if (typeof v === "number") a.volume += v;
    else {
      a.volume = null;
      if (v === "orientation-incoherente") a.orientationIncoherente = true;
      if (v === "relation-coques-non-qualifiee") a.relationCoquesNonQualifiee = true;
    }
  }
  return present;
}

/** Tout le contenu d'un contexte (imbrications comprises), dans le repère `W`. */
function mesurerContexte(m: Modele, c: Contexte, W: Matrice4, a: Accumulateur, profondeur: number, budget?: BudgetMetre): void {
  if (profondeur > PROFONDEUR_MAX) {
    if (budget) throw PROFOND;
    return;
  }
  if (budget) engager(budget, 1);
  mesurerGeometrie(c, W, a, budget);
  for (const id in c.occurrences) {
    if (!Object.hasOwn(c.occurrences, id)) continue;
    if (budget) engager(budget, 1);
    const occ = c.occurrences[id]!;
    const d = m.definitions[occ.definition];
    if (!d) continue;
    const sous = vide();
    mesurerContexte(m, d.contenu, composer(W, occ.transformation), sous, profondeur + 1, budget);
    taireVolume(occ, d, sous);
    fusionner(a, sous);
  }
}
/** (LOD-V) Objet reçu d'un IFC avec un vide non percé : son corps est plein à tort, son volume n'est pas évalué. */
function taireVolume(o: { readonly ifc?: IdentiteIfc }, d: Pick<Definition, "donnees">, a: Accumulateur): void {
  if (videsNonPercesDe(o, d)) a.volume = null;
}
function fusionner(a: Accumulateur, b: Accumulateur): void {
  a.aretes += b.aretes;
  a.faces += b.faces;
  a.nombreFaces += b.nombreFaces;
  a.volume = a.volume === null || b.volume === null ? null : a.volume + b.volume;
  if (b.orientationIncoherente) a.orientationIncoherente = true;
  if (b.relationCoquesNonQualifiee) a.relationCoquesNonQualifiee = true;
  if (b.min) etendre(a, b.min);
  if (b.max) etendre(a, b.max);
}

// ———————————————————————————————————————————————————————————— Métré

/** Métré de la portée : une ligne par définition (nombre d'occurrences), la géométrie nue choisie à part, le total. */
export function metre(m: Modele, portee: PorteeMetre): Metre {
  return metreInterne(m, portee);
}

export type ResultatMetreAgent =
  | { readonly ok: true; readonly mesures: Metre; readonly unites: number }
  | { readonly ok: false; readonly motif: MotifMetreBorne; readonly unites: number };

/** Même métré que l'interface, sans résultat partiel quand la garde s'arrête. */
export function metrePourAgent(m: Modele): ResultatMetreAgent {
  const budget: BudgetMetre = { unites: 0 };
  try {
    return { ok: true, mesures: metreInterne(m, { portee: "tout" }, budget), unites: budget.unites };
  } catch (e) {
    if (e !== EPUISE && e !== PROFOND) throw e;
    return { ok: false, motif: e === EPUISE ? "budget_metres_depasse" : "profondeur_metres_depassee", unites: budget.unites };
  }
}

function metreInterne(m: Modele, portee: PorteeMetre, budget?: BudgetMetre): Metre {
  const chemin = portee.portee === "selection" ? portee.chemin ?? [] : [];
  const contexte = contexteEtHeritage(m, chemin);
  const W0 = matriceChemin(m, chemin);
  if (!contexte || !W0) return { lignes: [], total: totalVide(), encombrement: null };
  const c = contexte.contenu;
  if (budget) engager(budget, 1);
  const ids = portee.portee === "tout" ? null : new Set(portee.ids);
  const parDefinition = new Map<string, { genre: GenreLigneMetre; nom: string; occurrences: Id[]; acc: Accumulateur }>();
  const ordre: string[] = [];
  for (const id in c.occurrences) {
    if (!Object.hasOwn(c.occurrences, id)) continue;
    if (budget) engager(budget, 1);
    const occ = c.occurrences[id]!;
    if (ids && !ids.has(occ.id)) continue;
    const d = m.definitions[occ.definition];
    if (!d) continue;
    const sous = vide();
    mesurerContexte(m, d.contenu, composer(W0, occ.transformation), sous, 1, budget);
    taireVolume(occ, d, sous);
    let l = parDefinition.get(d.id);
    if (!l) {
      l = { genre: d.genre, nom: d.nom, occurrences: [], acc: vide() };
      parDefinition.set(d.id, l);
      ordre.push(d.id);
    }
    l.occurrences.push(occ.id);
    fusionner(l.acc, sous);
  }
  // Géométrie nue : tout le contexte racine (portée « tout »), ou les faces et arêtes choisies.
  const nue = vide();
  let aNue = false;
  if (!ids) {
    aNue = mesurerGeometrie(c, W0, nue, budget);
  } else {
    const faces = Object.values(c.faces).filter((f) => ids.has(f.id));
    const aretesDesFaces = new Set<Id>();
    for (const f of faces) {
      ajouterFace(nue, c, f, W0);
      for (const b of [f.exterieur, ...f.trous]) for (let i = 0; i < b.length; i++) aretesDesFaces.add(cleArete(b[i] as Id, b[(i + 1) % b.length] as Id));
    }
    // Arêtes choisies, plus les arêtes des faces choisies (une seule fois chacune).
    for (const e of Object.values(c.aretes)) if (ids.has(e.id) || aretesDesFaces.has(cleArete(e.a, e.b))) ajouterArete(nue, c, e.id, W0);
    aNue = faces.length > 0 || Object.keys(c.aretes).some((id) => ids.has(id));
    // Des faces choisies une à une ne forment pas un objet : leur volume n'est pas évalué.
    nue.volume = faces.length > 0 ? null : 0;
  }
  const lignes: LigneMetre[] = ordre.map((k) => {
    const l = parDefinition.get(k)!;
    return ligne(k, l.genre, l.nom, l.occurrences, l.occurrences.length, l.acc);
  });
  if (aNue) lignes.push(ligne("geometrie", "geometrie", "", [], 1, { ...nue, volume: nue.nombreFaces === 0 ? null : nue.volume }));
  const env = vide();
  for (const l of [...parDefinition.values()].map((x) => x.acc)) fusionner(env, { ...l, volume: 0 });
  if (aNue) fusionner(env, { ...nue, volume: 0 });
  return { lignes, total: totaliser(lignes), encombrement: env.min && env.max ? { min: env.min, max: env.max } : null };
}

/** Contexte de l'instance ouverte et valeurs héritées de l'ancêtre le plus proche. */
function contexteEtHeritage(m: Modele, chemin: readonly Id[]): { contenu: Contexte; materiau: Id | undefined; balise: Id | undefined } | null {
  let contenu = m.racine;
  let materiau: Id | undefined;
  let balise: Id | undefined;
  for (const id of chemin) {
    const occ = contenu.occurrences[id];
    const d = occ && m.definitions[occ.definition];
    if (!occ || !d) return null;
    contenu = d.contenu;
    materiau = occ.materiau ?? materiau;
    balise = occ.balise ?? balise;
  }
  return { contenu, materiau, balise };
}

function ligne(cle: string, genre: GenreLigneMetre, nom: string, occurrences: readonly Id[], nombre: number, a: Accumulateur): LigneMetre {
  // Un objet sans aucune face n'a pas de volume à évaluer : il est « non évalué », jamais zéro.
  const volume = a.nombreFaces === 0 ? null : a.volume;
  return { cle, genre, nom, occurrences, nombre, aretes: a.aretes, faces: a.faces, nombreFaces: a.nombreFaces, volume, motifVolume: volume !== null ? null : a.orientationIncoherente ? "orientation-incoherente" : a.relationCoquesNonQualifiee ? "relation-coques-non-qualifiee" : "non-solide" };
}

const totalVide = (): TotalMetre => ({ nombre: 0, aretes: 0, faces: 0, nombreFaces: 0, volume: null, volumesEvalues: 0, nonEvalues: [] });

function totaliser(lignes: readonly LigneMetre[]): TotalMetre {
  let volume: number | null = null;
  let volumesEvalues = 0;
  const nonEvalues: string[] = [];
  for (const l of lignes) {
    if (l.volume === null) nonEvalues.push(l.nom);
    else {
      volume = (volume ?? 0) + l.volume;
      volumesEvalues += l.nombre;
    }
  }
  return {
    nombre: lignes.reduce((s, l) => s + l.nombre, 0),
    aretes: lignes.reduce((s, l) => s + l.aretes, 0),
    faces: lignes.reduce((s, l) => s + l.faces, 0),
    nombreFaces: lignes.reduce((s, l) => s + l.nombreFaces, 0),
    volume,
    volumesEvalues,
    nonEvalues,
  };
}

// ———————————————————————————————————————————————————————————— Export

/** Nombre au format français : virgule décimale, deux décimales (comme le panneau). */
export const nombreFr = (v: number, decimales = 2): string => v.toFixed(decimales).replace(".", ",");

/** Ce que le total des volumes ne compte pas ; vide quand il est complet ou « non évalué ». */
const notePartiel = ({ total: t }: Metre, dire: (evalues: number, nombre: number, exclus: readonly string[]) => string): string =>
  t.volume !== null && t.volumesEvalues < t.nombre ? dire(t.volumesEvalues, t.nombre, t.nonEvalues).replace(/[\t\r\n]+/g, " ") : "";

/**
 * CSV du métré au format français (D9-F10-037) : BOM, séparateur « ; », virgule décimale ; une ligne par objet puis le
 * total ; un volume non évalué est écrit « non évalué », et un total de volumes partiel le dit dans la colonne « Genre »
 * de sa ligne (colonnes et nombres inchangés). `libelles` : en-têtes et libellés (traduits par l'interface).
 */
export function csvMetre(
  r: Metre,
  libelles: { readonly entetes: readonly [string, string, string, string, string, string]; readonly genre: Readonly<Record<GenreLigneMetre, string>>; readonly geometrie: string; readonly total: string; readonly nonEvalue: string;
    readonly volumePartiel: (evalues: number, nombre: number, exclus: readonly string[]) => string },
): string {
  const cellule = (s: string): string => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const vol = (v: number | null): string => (v === null ? libelles.nonEvalue : nombreFr(v));
  const lignes = [libelles.entetes.map(cellule).join(";")];
  for (const l of r.lignes) {
    lignes.push([l.genre === "geometrie" ? libelles.geometrie : l.nom, libelles.genre[l.genre], String(l.nombre), nombreFr(l.aretes), nombreFr(l.faces), vol(l.volume)].map(cellule).join(";"));
  }
  lignes.push([libelles.total, notePartiel(r, libelles.volumePartiel), String(r.total.nombre), nombreFr(r.total.aretes), nombreFr(r.total.faces), vol(r.total.volume)].map(cellule).join(";"));
  return `﻿${lignes.join("\r\n")}\r\n`;
}

/** Texte tabulé pour tableur, avec l'avertissement dans la cellule à droite du volume partiel. */
export function texteCopieMetre(r: Metre, libelles: { readonly nombre: string; readonly aretes: string; readonly faces: string; readonly volume: string; readonly encombrement: string; readonly nonEvalue: string; readonly volumePartiel: (evalues: number, nombre: number, exclus: readonly string[]) => string }): string {
  const t = r.total;
  const e = r.encombrement;
  const note = notePartiel(r, libelles.volumePartiel);
  const avertissement = note && `\t${note}`;
  return [
    `${libelles.nombre}\t${t.nombre}`,
    `${libelles.aretes}\t${nombreFr(t.aretes)} m`,
    `${libelles.faces}\t${nombreFr(t.faces)} m²`,
    `${libelles.volume}\t${t.volume === null ? libelles.nonEvalue : `${nombreFr(t.volume)} m³`}${avertissement}`,
    ...(e ? [`${libelles.encombrement}\t${nombreFr(e.max.x - e.min.x)} × ${nombreFr(e.max.y - e.min.y)} × ${nombreFr(e.max.z - e.min.z)} m`] : []),
  ].join("\n");
}

// ———————————————————————————————————————————————————————————— Menu Aire (même calcul)

export type QuoiAire = "selection" | "balise" | "materiau";

/**
 * Aire du menu contextuel, par le même parcours que le métré (coordonnées du monde, imbrications comprises) :
 * - « selection » : faces choisies, plus toutes les faces des objets choisis ;
 * - « materiau » : toutes les faces du modèle dont la matière visible (recto, sinon celle de l'objet le plus proche)
 *   est celle du premier élément choisi ;
 * - « balise » : toutes les faces du modèle dont la balise (de la face, sinon de l'objet le plus proche) est celle du
 *   premier élément choisi.
 * `null` si rien ne désigne de référence ; `{ aire: 0, nombre: 0 }` si aucune face ne correspond.
 */
export function aireMetree(m: Modele, quoi: QuoiAire, selection: readonly Id[], chemin: readonly Id[] = []): { readonly aire: number; readonly nombre: number } | null {
  const contexte = contexteEtHeritage(m, chemin);
  const W0 = matriceChemin(m, chemin);
  if (!contexte || !W0) return null;
  const c = contexte.contenu;
  const choix = new Set(selection);
  let aire = 0;
  let nombre = 0;
  const compter = (cx: Contexte, f: Face, W: Matrice4): void => {
    aire += aireFaceMonde(cx, f, W);
    nombre += 1;
  };
  const toutesLesFaces = (cx: Contexte, W: Matrice4, materiau: string | undefined, balise: string | undefined, rappel: (cx: Contexte, f: Face, W: Matrice4, mat: string | undefined, bal: string | undefined) => void, prof: number): void => {
    if (prof > PROFONDEUR_MAX) return;
    for (const f of Object.values(cx.faces)) rappel(cx, f, W, f.materiauRecto ?? materiau, f.balise ?? balise);
    for (const occ of Object.values(cx.occurrences)) {
      const d = m.definitions[occ.definition];
      if (d) toutesLesFaces(d.contenu, composer(W, occ.transformation), occ.materiau ?? materiau, occ.balise ?? balise, rappel, prof + 1);
    }
  };
  if (quoi === "selection") {
    for (const f of Object.values(c.faces)) if (choix.has(f.id)) compter(c, f, W0);
    for (const occ of Object.values(c.occurrences)) {
      if (!choix.has(occ.id)) continue;
      const d = m.definitions[occ.definition];
      if (d) toutesLesFaces(d.contenu, composer(W0, occ.transformation), undefined, undefined, (cx, f, W) => compter(cx, f, W), 1);
    }
    return { aire, nombre };
  }
  // Référence : le premier élément choisi (face, sinon objet) du contexte ouvert.
  const face = Object.values(c.faces).find((f) => choix.has(f.id));
  const occ = Object.values(c.occurrences).find((o) => choix.has(o.id));
  if (!face && !occ) return null;
  const ref = quoi === "materiau"
    ? (face ? face.materiauRecto : occ?.materiau) ?? contexte.materiau
    : (face ? face.balise : occ?.balise) ?? contexte.balise;
  toutesLesFaces(m.racine, IDENTITE, undefined, undefined, (cx, f, W, mat, bal) => {
    if ((quoi === "materiau" ? mat : bal) === ref) compter(cx, f, W);
  }, 0);
  return { aire, nombre };
}

/** Quantités géométriques d'un objet sans reprendre celles de ses enfants classés séparément. */
export function quantitesGeometrieClassee(m: Modele, c: Contexte, W: Matrice4, enfants = false) {
  const a = vide();
  if (enfants) mesurerContexte(m, c, W, a, 0);
  else {
    for (const id of Object.keys(c.aretes)) ajouterArete(a, c, id, W);
    for (const f of Object.values(c.faces)) ajouterFace(a, c, f, W);
    const v = a.nombreFaces ? volumeCoques(c, W) : null;
    a.volume = typeof v === "number" ? v : null;
  }
  return { longueur: Object.keys(c.aretes).length ? a.aretes : null, surface: a.nombreFaces ? a.faces : null,
    volume: a.nombreFaces ? a.volume : null };
}

/** C2 D7 : mêmes mètres du monde que le menu Aire, regroupés en un seul parcours par balise effectivement demandée. */
export function surfacesMetreesParBalise(m: Modele, balises: ReadonlySet<Id>): ReadonlyMap<Id, number> | null {
  if (balises.size > 48) return null;
  const resultat = new Map<Id, number>();
  let visites = 0;
  function lire(cx: Contexte, W: Matrice4, heritage: Id | undefined, profondeur: number): boolean {
    if (profondeur > PROFONDEUR_MAX || ++visites > 100_000) return false;
    for (const f of Object.values(cx.faces)) {
      if (++visites > 100_000) return false;
      const b = f.balise ?? heritage;
      if (!b || !balises.has(b)) continue;
      const a = aireFaceMonde(cx, f, W);
      if (!Number.isFinite(a) || a <= 0) continue;
      resultat.set(b, (resultat.get(b) ?? 0) + a);
    }
    for (const o of Object.values(cx.occurrences)) {
      const d = m.definitions[o.definition];
      if (d && !lire(d.contenu, composer(W, o.transformation), o.balise ?? heritage, profondeur + 1)) return false;
    }
    return true;
  }
  return lire(m.racine, IDENTITE, undefined, 0) ? resultat : null;
}

/** Occurrence réelle, avec le chemin complet plutôt que l'identité d'une définition partagée. */
export interface MesureOccurrenceClassee extends GrandeursMetre {
  readonly chemin: readonly Id[];
  readonly nom: string;
  readonly balise?: Id;
  readonly matiere?: Id;
  readonly genreMetier?: string;
  readonly aAretes: boolean;
  readonly surfaceMurNonQualifiee: boolean;
  readonly provenanceNonProuvee: boolean;
  /** Surface selon la définition de la classe ; `faces` reste la somme de toutes les faces. */
  readonly surfaceDefinie: SurfaceDefinie;
  /** Mur entier, dessiné ou reçu : sa surface suit la règle des murs. */
  readonly mur?: true;
  /** Classe IFC de l'objet importé dont la surface est calculée. */
  readonly importeIfc?: string;
  readonly orientationIncoherente: boolean;
  readonly relationCoquesNonQualifiee: boolean;
}
export type InventaireOccurrencesMetrees =
  | { readonly ok: true; readonly objets: readonly MesureOccurrenceClassee[]; readonly geometrieNue: boolean }
  | { readonly ok: false; readonly motif: MotifMetreBorne };

type MatiereMetree = { readonly id: Id } | "absente-ou-mixte" | undefined;
const joindreMatieres = (a: MatiereMetree, b: MatiereMetree): MatiereMetree =>
  a === undefined ? b : b === undefined ? a :
    a === "absente-ou-mixte" || b === "absente-ou-mixte" || a.id !== b.id ? "absente-ou-mixte" : a;

/** Poses gardées par contenu ; un composant posé plus souvent se mesure de nouveau. */
const POSES_GARDEES = 512;
interface MesureGardee { readonly acc: Readonly<Accumulateur>; readonly unites: number }
/**
 * Mesure de la géométrie propre d'un contenu dans un repère du monde. Un contenu n'est jamais modifié sur place : tant
 * que lui et sa pose restent, la mesure ne peut pas changer. Matière, balise et provenance n'en font pas partie.
 */
const mesuresGardees = new WeakMap<Contexte, Map<string, MesureGardee>>();

function mesureClassee(c: Contexte, W: Matrice4, budget: BudgetMetre): { readonly acc: Accumulateur; readonly nouvelles: number } {
  const poses = mesuresGardees.get(c) ?? new Map<string, MesureGardee>();
  const pose = W.join(",");
  const gardee = poses.get(pose);
  if (gardee) {
    engager(budget, gardee.unites);
    return { acc: { ...gardee.acc }, nouvelles: 0 };
  }
  // Même garde, unité par unité, que sans mesure gardée : un contenu démesuré s'arrête en cours de route.
  const propre: BudgetMetre = { unites: 0, limite: (budget.limite ?? BUDGET_METRE_AGENT) - budget.unites };
  const acc = vide();
  mesurerGeometrie(c, W, acc, propre);
  engager(budget, propre.unites);
  if (poses.size >= POSES_GARDEES) poses.clear();
  poses.set(pose, { acc: { ...acc }, unites: propre.unites });
  mesuresGardees.set(c, poses);
  return { acc, nouvelles: propre.unites };
}

/** Unités mesurées entre deux pauses de `preparerMesuresClassees`. */
const UNITES_PAR_PAQUET = 1_000;
const UNITES_PAR_EMPREINTE = 100;
/**
 * Mesure d'avance, par paquets, ce que `inventorierOccurrencesMetrees` lira. Ne rend aucune valeur : l'inventaire fait
 * ensuite le même calcul, plus vite. Un modèle déjà mesuré se parcourt sans pause ; au-delà des gardes, la préparation
 * s'arrête et l'inventaire donne le motif.
 */
export function* preparerMesuresClassees(m: Modele, limite: number = BUDGET_METRE_CLASSE): Generator<void, void, void> {
  const budget: BudgetMetre = { unites: 0, limite };
  let paquet = 0;
  function* visiter(c: Contexte, W: Matrice4, profondeur: number): Generator<void, void, void> {
    if (profondeur > PROFONDEUR_MAX) throw PROFOND;
    engager(budget, 1);
    if (profondeur > 0) {
      paquet += mesureClassee(c, W, budget).nouvelles;
      if (paquet >= UNITES_PAR_PAQUET) { paquet = 0; yield; }
    }
    for (const o of Object.values(c.occurrences)) {
      // La surface d'une baie importée dépend de l'empreinte de sa forme, presque aussi longue à calculer que sa mesure.
      if (o.ifc?.baie?.pose && preparerEmpreinte(m, o.definition)) paquet += UNITES_PAR_EMPREINTE;
      if (Object.hasOwn(m.definitions, o.definition)) yield* visiter(m.definitions[o.definition]!.contenu, composer(W, o.transformation), profondeur + 1);
    }
  }
  try {
    yield* visiter(m.racine, IDENTITE, 0);
  } catch (e) {
    if (e !== EPUISE && e !== PROFOND) throw e;
  }
}

/** Lecteur du métré classé : une visite, mêmes trous et mêmes transformations monde. */
export function inventorierOccurrencesMetrees(m: Modele, portee: PorteeMetre, limite: number = BUDGET_METRE_CLASSE): InventaireOccurrencesMetrees {
  const budget: BudgetMetre = { unites: 0, limite };
  const objets: MesureOccurrenceClassee[] = [];
  const chemin = portee.portee === "selection" ? (portee.chemin ?? []) : [];
  const ouvert = contexteEtHeritage(m, chemin);
  const monde = matriceChemin(m, chemin);
  if (!ouvert || !monde) return { ok: true, objets, geometrieNue: false };
  const ids = portee.portee === "selection" ? new Set(portee.ids) : null;
  const genres = new Map<Id, string | null>();
  const genre = (nom: string, objetsNat: Readonly<Record<Id, { readonly occurrence: Id }>> | undefined): void => {
    for (const o of Object.values(objetsNat ?? {})) {
      engager(budget, 1);
      const precedent = genres.get(o.occurrence);
      genres.set(o.occurrence, precedent === undefined || precedent === nom ? nom : null);
    }
  };

  const murs = new Set<Id>();
  const definitionsMurs = new Set<Id>();
  const estMur = (o: Contexte["occurrences"][Id]) => murs.has(o.id) || definitionsMurs.has(o.definition) || m.definitions[o.definition]?.provenanceMetre === "mur";
  // Copie d'un mur entier (revues Codex #835) : le genre « mur » ne se déduit que pour une occurrence dont la définition
  // est celle d'un mur posé encore présent, où qu'il soit rangé (parent entier attesté). Il ne s'infère jamais d'un
  // enfant de provenance mur : une couche détachée, même rangée dans une autre, n'est pas un mur entier. Cette preuve
  // est indépendante de `dansMur` (provenance héritée, qui protège les surfaces) : une copie entière rangée sous une
  // couche détachée reste un mur ; les affectations concurrentes parent/enfant relèvent de la garde du classement.
  const surfaceDe = lecteurSurfaces(m);
  const definitionsMursEntiers = new Set<Id>();
  const estMurEntier = (definition: Id): boolean => definitionsMursEntiers.has(definition);
  function parcourir(c: Contexte, W: Matrice4, prefixe: readonly Id[], matiere: Id | undefined, balise: Id | undefined, dansMur: boolean): {
    acc: Accumulateur; aAretes: boolean; mm: MatiereMetree; surfaceMurNonQualifiee: boolean; provenanceNonProuvee: boolean; support: SupportFaces | null | undefined;
  } {
    if (prefixe.length > PROFONDEUR_MAX) throw PROFOND;
    engager(budget, 1);
    let aAretes = Object.keys(c.aretes).length > 0;
    const { acc } = mesureClassee(c, W, budget);
    let surfaceMurNonQualifiee = dansMur;
    let provenanceNonProuvee = false;
    // Seul contexte qui porte des faces ; null dès qu'il y en a deux, absent s'il n'y en a pas.
    let support: SupportFaces | null | undefined = Object.keys(c.faces).length > 0 ? { contexte: c, monde: W } : undefined;
    let mm: MatiereMetree;
    for (const f of Object.values(c.faces)) {
      const a = f.materiauRecto ?? matiere;
      const b = f.materiauVerso ?? matiere;
      mm = joindreMatieres(mm, a && (b === undefined || a === b) ? { id: a } : "absente-ou-mixte");
    }
    // Une géométrie filaire n'autorise pas à déduire une matière de face.
    if (aAretes && acc.nombreFaces === 0) mm = "absente-ou-mixte";
    for (const o of Object.values(c.occurrences)) {
      const enfant = occurrence(o, W, prefixe, matiere, balise, dansMur);
      if (!enfant) continue;
      fusionner(acc, enfant.acc);
      aAretes ||= enfant.aAretes;
      surfaceMurNonQualifiee ||= enfant.surfaceMurNonQualifiee;
      provenanceNonProuvee ||= enfant.provenanceNonProuvee;
      if (enfant.support !== undefined) support = support === undefined ? enfant.support : null;
      mm = joindreMatieres(mm, enfant.mm);
    }
    return { acc, aAretes, mm, surfaceMurNonQualifiee, provenanceNonProuvee, support };
  }
  function occurrence(o: Contexte["occurrences"][Id], W: Matrice4, parent: readonly Id[], matiere: Id | undefined, balise: Id | undefined, dansMur: boolean) {
    engager(budget, 1);
    if (!Object.hasOwn(m.definitions, o.definition)) return null;
    const d = m.definitions[o.definition]!;
    const p = [...parent, o.id];
    const b = o.balise ?? balise;
    const Wo = composer(W, o.transformation);
    const s = parcourir(d.contenu, Wo, p, o.materiau ?? matiere, b, dansMur || estMur(o));
    taireVolume(o, d, s.acc);
    const v = ligne(d.id, d.genre, o.nom ?? d.nom, [o.id], 1, s.acc);
    // Genres métiers attestés dans le modèle natif, jamais déduits d'un nom ou d'une classe IFC.
    // Une copie d'un mur natif partage sa définition sans annotation propre : le premier niveau de provenance mur
    // (hors couches d'un mur déjà traversé) porte le genre « mur » (revue Codex #835).
    const g = genres.get(o.id) ?? (estMurEntier(o.definition) ? "mur" : undefined);
    // Une ancienne copie unique peut avoir perdu toute filiation. L’absence de preuve
    // n’est ni une preuve de mur ni une preuve de groupement indépendant.
    if (d.genre === "groupe" && !d.provenanceMetre && !g && !estMur(o)) s.provenanceNonProuvee = true;
    objets.push({
      chemin: p, nom: v.nom, aretes: v.aretes, faces: v.faces, nombreFaces: v.nombreFaces,
      volume: v.volume, motifVolume: v.motifVolume, aAretes: s.aAretes,
      surfaceMurNonQualifiee: s.surfaceMurNonQualifiee, provenanceNonProuvee: s.provenanceNonProuvee,
      surfaceDefinie: surfaceDe(o, g, s.support ?? null, Wo), ...(g === "mur" || (!g && estClasseMur(o.ifc?.classe)) ? { mur: true as const } : {}), ...(o.ifc && !g ? { importeIfc: o.ifc.classe } : {}),
      orientationIncoherente: !!s.acc.orientationIncoherente,
      relationCoquesNonQualifiee: !!s.acc.relationCoquesNonQualifiee,
      ...(b && Object.hasOwn(m.annotations?.balises ?? {}, b) ? { balise: b } : {}),
      ...(s.mm && s.mm !== "absente-ou-mixte" && Object.hasOwn(m.annotations?.materiaux ?? {}, s.mm.id) ? { matiere: s.mm.id } : {}),
      ...(g ? { genreMetier: g } : {}),
    });
    return s;
  }
  try {
    genre("mur", m.annotations?.murs);
    const annotes = new Set<Id>();
    for (const mur of Object.values(m.annotations?.murs ?? {})) {
      murs.add(mur.occurrence);
      annotes.add(mur.occurrence);
    }
    // Murs posés rangés dans des groupes : un seul passage sur les occurrences de tous les contextes (budget débité
    // par occurrence), sans croiser contextes et murs annotés (revue Codex C #835, coût).
    if (annotes.size) for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)]) {
      const occurrences = Object.values(c.occurrences);
      engager(budget, 1 + occurrences.length);
      for (const o of occurrences) if (annotes.has(o.id)) definitionsMursEntiers.add(o.definition);
    }
    for (const id of definitionsNativesMurs(m, n => engager(budget, n))) definitionsMurs.add(id);
    let parent = m.racine;
    let sousMur = false;
    for (const id of chemin) {
      const o = parent.occurrences[id]!;
      sousMur ||= estMur(o);
      parent = m.definitions[o.definition]!.contenu;
    }
    genre("dalle", m.annotations?.dalles);
    genre("toiture", m.annotations?.toitures);
    genre("escalier", m.annotations?.escaliers);
    genre("escalier", m.annotations?.escaliersV2);
    genre("garde-corps", m.annotations?.gardeCorps);
    genre("rampe", m.annotations?.rampes);
    genre("menuiserie", m.annotations?.menuiseriesGenerees);
    for (const o of Object.values(ouvert.contenu.occurrences)) {
      engager(budget, 1);
      if (!ids || ids.has(o.id)) occurrence(o, monde, chemin, ouvert.materiau, ouvert.balise, sousMur);
    }
    const geometrieNue = [ouvert.contenu.aretes, ouvert.contenu.faces].some(
      table => ids !== null ? Object.keys(table).some(id => ids.has(id)) : Object.keys(table).length > 0,
    );
    return { ok: true, objets, geometrieNue };
  } catch (e) {
    if (e !== EPUISE && e !== PROFOND) throw e;
    return { ok: false, motif: e === EPUISE ? "budget_metres_depasse" : "profondeur_metres_depassee" };
  }
}
