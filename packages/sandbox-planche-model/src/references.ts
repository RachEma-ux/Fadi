/**
 * Références verrouillées (cas 4 du catalogue des extensions, lot C4, étape 3 : D10-F14-024, D10-F23a-011).
 *
 * Une référence est une maquette reçue (OBJ, STL, IFC triangulé) affichée dans la Planche sans être fusionnée au dessin :
 * le modèle ne garde que sa fiche (nom, format, fichier archivé en base avec son empreinte, unité, placement, version) ;
 * les triangles sont relus du fichier archivé à l'ouverture et dessinés d'un bloc, sans plafond de triangles du dessin.
 * Recharger une référence remplace son fichier (nouvelle version) en gardant son placement. Verrouillée, elle refuse
 * tout déplacement. Le contrôle de récolement mesure, pour chaque sommet du dessin, la distance à la référence (relevé
 * de récolement) et signale ceux qui dépassent la tolérance déclarée ; sans tolérance déclarée, rien n'est jugé.
 * Préfixe d'identifiant « u ».
 */
import type { Contexte, Id, Matrice4, Modele } from "./geometrie-libre.js";
import { appliquer, composer, modifierAnnotations } from "./geometrie-libre.js";
import { maillagesPlanche } from "./representation.js";

/** (Étape 7) Les formats des fabricants servent aussi aux relevés au capteur posés en référence. */
/** (Étape 7f) Les nuages de points (LAS, XYZ, PTS, PLY sans faces) sont aussi des références, marquées `nuage`. */
export type FormatReference = "obj" | "stl" | "ifc" | "gltf" | "glb" | "ply" | "3mf" | "dae" | "3ds" | "fbx" | "step" | "las" | "laz" | "xyz" | "pts" | "planche";
export const FORMATS_REFERENCE: readonly FormatReference[] = ["obj", "stl", "ifc", "gltf", "glb", "ply", "3mf", "dae", "3ds", "fbx", "step", "las", "laz", "xyz", "pts"];
// (F19, lot 3) « planche » : une Planche du compte, jamais un fichier choisi (hors de `FORMATS_REFERENCE`).
const estFormatReference = (v: unknown): v is FormatReference => typeof v === "string" && (v === "planche" || (FORMATS_REFERENCE as readonly string[]).includes(v));
/**
 * Lecteur de compatibilité (retour d'image, revue F15.7) : une version plus récente peut écrire une référence d'un format
 * que celle-ci ne lit pas encore (FBX, LAZ…). La fiche reste valide et intacte (jamais réécrite ni retirée), signalée
 * « format non pris en charge par cette version » et non dessinée, au lieu de rendre toute la Planche illisible.
 */
/** Format d'une fiche écrite par une version plus récente : gardé tel quel, jamais décodé ici. */
export type FormatReferenceInconnu = string & { readonly __formatInconnu: true };
const FORMAT_INCONNU = /^[a-z0-9]{2,8}$/;
const estFormatLisible = (v: unknown): boolean => estFormatReference(v) || (typeof v === "string" && FORMAT_INCONNU.test(v));
/** Le format de la référence est lu par cette version (sinon : fiche gardée, non dessinée). */
/**
 * Revue #771 (Codex B) : le format PERSISTÉ d'une fiche peut venir d'une version plus récente (inconnu ici) ; le format
 * DÉCODABLE est l'union fermée. La garde affine le type : seule une fiche qui la passe va au lecteur.
 */
export const formatReferencePrisEnCharge = <R extends Pick<Reference, "format">>(r: R): r is R & { readonly format: FormatReference } => estFormatReference(r.format);

/** Fichier archivé tel quel en base. */
export interface FichierReference {
  /** `sbxref_<uuid>`. */
  readonly id: string;
  /** SHA-256 hexadécimal. */
  readonly empreinte: string;
  /** Octets. */
  readonly taille: number;
}

export interface PlacementReference {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radians, autour de la verticale, sens trigonométrique vu de dessus. */
  readonly rotation: number;
}

export interface Reference {
  readonly id: Id;
  readonly nom: string;
  /** Format persisté : un format de cette version, ou celui d'une version plus récente (`FormatReferenceInconnu`). */
  readonly format: FormatReference | FormatReferenceInconnu;
  readonly fichier: FichierReference;
  /** Facteur de l'unité du fichier vers le mètre (lu dans l'IFC, choisi pour OBJ et STL). */
  readonly echelle: number;
  readonly placement: PlacementReference;
  readonly verrouille: boolean;
  readonly visible: boolean;
  readonly opacite: number;
  /** 1 à l'import, +1 à chaque rechargement. */
  readonly version: number;
  /** AAAA-MM-JJ du dernier chargement. */
  readonly chargeLe: string;
  /** Nombre de triangles lus au dernier chargement (information). */
  readonly triangles: number;
  /** Tolérance du récolement (m) ; null = non déclarée, rien n'est jugé. */
  readonly tolerance: number | null;
  /** (Étape 7) Axe vertical du fichier quand ce n'est pas Z (relevés glTF, PLY…) ; absent = Z. */
  readonly axe?: "y";
  /** (Étape 7f) Nuage de points : nombre de points du fichier ; absent = maillage. */
  readonly nuage?: { readonly points: number };
  /**
   * (F19, lot 3 ; D11-F18-055) Planche du compte prise en référence (format « planche ») : son identifiant, la version
   * prise et sa date d'enregistrement (ISO). Le fichier archivé est le maillage de cette version (STL), relu à l'ouverture.
   */
  readonly source?: SourcePlanche;
}

export interface SourcePlanche {
  readonly planche: string;
  readonly version: number;
  readonly modifieLe: string;
  /** Planche née d'« Extraire en Planche liée » (la fiche dit « extraite le »). */
  readonly extraite?: true;
}
const estSourcePlanche = (v: unknown): v is SourcePlanche =>
  estObjet(v) && typeof v["planche"] === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v["planche"]) && Number.isInteger(v["version"]) && (v["version"] as number) >= 1 && typeof v["modifieLe"] === "string" && !Number.isNaN(Date.parse(v["modifieLe"])) && (v["modifieLe"] as string).length <= 40 && (v["extraite"] === undefined || v["extraite"] === true);

/** (Étape 7f) Une référence est-elle un nuage de points ? */
export const estNuage = (r: Pick<Reference, "nuage">): r is Reference & { readonly nuage: { readonly points: number } } => r.nuage !== undefined;

export const NOM_REFERENCE_MAX = 200;
export const REFERENCES_MAX = 32;
/** Tolérance déclarée : de 0,1 mm à 10 m. */
export const TOLERANCE_MIN = 0.0001;
export const TOLERANCE_MAX = 10;

export type ErreurReference = "absent" | "verrouille" | "fichier" | "echelle" | "position" | "opacite" | "tolerance" | "limite" | "date";
export type ResultatReference = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurReference };

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const estDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const estFichierReference = (v: unknown): v is FichierReference =>
  estObjet(v) &&
  typeof v["id"] === "string" && /^sbxref_[0-9a-f-]{36}$/.test(v["id"]) &&
  typeof v["empreinte"] === "string" && /^[0-9a-f]{64}$/.test(v["empreinte"]) &&
  Number.isInteger(v["taille"]) && (v["taille"] as number) > 0;

export const estPlacementReference = (v: unknown): v is PlacementReference => estObjet(v) && fini(v["x"]) && fini(v["y"]) && fini(v["z"]) && fini(v["rotation"]);

const estTolerance = (v: unknown): v is number | null => v === null || (fini(v) && v >= TOLERANCE_MIN && v <= TOLERANCE_MAX);
const estEchelle = (v: unknown): v is number => fini(v) && v > 0 && v <= 1000;

/** Référence reçue (document, delta) : jamais crue sur parole. */
export function estReference(id: Id, v: unknown): v is Reference {
  if (!estObjet(v)) return false;
  return (
    v["id"] === id &&
    /^u[0-9a-z]+$/.test(id) &&
    typeof v["nom"] === "string" && (v["nom"] as string).length <= NOM_REFERENCE_MAX &&
    estFormatLisible(v["format"]) &&
    (v["axe"] === undefined || v["axe"] === "y") &&
    // Format inconnu de cette version : seule la forme de `nuage` est contrôlée (sa liste de formats n'est pas connue ici).
    (v["nuage"] === undefined || (estObjet(v["nuage"]) && Number.isInteger(v["nuage"]["points"]) && (v["nuage"]["points"] as number) > 0 && (!estFormatReference(v["format"]) || ["las", "laz", "xyz", "pts", "ply"].includes(v["format"] as string)))) &&
    (v["nuage"] !== undefined || !["las", "laz", "xyz", "pts"].includes(v["format"] as string)) &&
    estFichierReference(v["fichier"]) &&
    estEchelle(v["echelle"]) &&
    estPlacementReference(v["placement"]) &&
    typeof v["verrouille"] === "boolean" &&
    typeof v["visible"] === "boolean" &&
    fini(v["opacite"]) && (v["opacite"] as number) >= 0.1 && (v["opacite"] as number) <= 1 &&
    Number.isInteger(v["version"]) && (v["version"] as number) >= 1 &&
    estDate(v["chargeLe"]) &&
    Number.isInteger(v["triangles"]) && (v["triangles"] as number) >= 0 &&
    estTolerance(v["tolerance"]) &&
    // (F19, lot 3) Une Planche prise en référence a sa source ; un fichier n'en a pas.
    (v["format"] === "planche" ? estSourcePlanche(v["source"]) && v["nuage"] === undefined : v["source"] === undefined)
  );
}

/** (F19, lot 3) Planches du compte prises en référence par ce dessin (identifiants, sans doublon). */
export const planchesReferencees = (m: Modele): string[] => [...new Set(referencesDe(m).flatMap((r) => (r.source ? [r.source.planche] : [])))];

export const referencesDe = (m: Modele): Reference[] => Object.values(m.annotations?.references ?? {}).sort((a, b) => a.id.localeCompare(b.id, "fr", { numeric: true }));

const modifierReference = (m: Modele, id: Id, fn: (r: Reference) => Reference | ErreurReference, verrouExige: boolean): ResultatReference => {
  const r = m.annotations?.references?.[id];
  if (!r) return { ok: false, erreur: "absent" };
  if (verrouExige && r.verrouille) return { ok: false, erreur: "verrouille" };
  const n = fn(r);
  if (typeof n === "string") return { ok: false, erreur: n };
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.references[id] = n)).modele, id };
};

/** Ajoute une référence (un pas) : verrouillée, visible, à l'origine du projet sauf placement donné. */
export function ajouterReference(m: Modele, v: { readonly nom: string; readonly format: FormatReference; readonly fichier: FichierReference; readonly echelle: number; readonly triangles: number; readonly date: string; readonly placement?: PlacementReference; readonly axe?: "y" | "z"; readonly nuage?: { readonly points: number }; readonly source?: SourcePlanche }): ResultatReference {
  if ((v.format === "planche") !== (v.source !== undefined) || (v.source !== undefined && !estSourcePlanche(v.source))) return { ok: false, erreur: "fichier" };
  if (!estFichierReference(v.fichier) || !Number.isInteger(v.triangles) || v.triangles < 0) return { ok: false, erreur: "fichier" };
  if (!estEchelle(v.echelle)) return { ok: false, erreur: "echelle" };
  if (v.placement !== undefined && !estPlacementReference(v.placement)) return { ok: false, erreur: "position" };
  if (!estDate(v.date)) return { ok: false, erreur: "date" };
  if (v.nuage !== undefined ? !Number.isInteger(v.nuage.points) || v.nuage.points <= 0 : ["las", "laz", "xyz", "pts"].includes(v.format)) return { ok: false, erreur: "fichier" };
  if (referencesDe(m).length >= REFERENCES_MAX) return { ok: false, erreur: "limite" };
  // Revue #771 : même paire format/nuage que le lecteur (un OBJ ne porte pas de nuage).
  if (v.nuage !== undefined && !["las", "laz", "xyz", "pts", "ply"].includes(v.format)) return { ok: false, erreur: "fichier" };
  let id = "" as Id;
  const modele = modifierAnnotations(m, (a, nouvel) => {
    id = nouvel("u");
    a.references[id] = { id, nom: v.nom.trim().slice(0, NOM_REFERENCE_MAX), format: v.format, fichier: v.fichier, echelle: v.echelle, placement: v.placement ?? { x: 0, y: 0, z: 0, rotation: 0 }, verrouille: true, visible: true, opacite: 0.6, version: 1, chargeLe: v.date, triangles: v.triangles, tolerance: null, ...(v.axe === "y" ? { axe: "y" as const } : {}), ...(v.nuage ? { nuage: { points: v.nuage.points } } : {}), ...(v.source ? { source: { planche: v.source.planche, version: v.source.version, modifieLe: v.source.modifieLe, ...(v.source.extraite ? { extraite: true as const } : {}) } } : {}) };
  }).modele;
  return { ok: true, modele, id };
}

/**
 * Recharge une référence avec une nouvelle version de son fichier : placement, verrou, affichage et tolérance gardés.
 * Le même fichier (même empreinte) n'est pas une nouvelle version : refusé (« fichier »).
 */
export const rechargerReference = (m: Modele, id: Id, v: { readonly nom: string; readonly format?: FormatReference; readonly fichier: FichierReference; readonly echelle: number; readonly triangles: number; readonly date: string; readonly axe?: "y" | "z"; readonly nuage?: { readonly points: number }; readonly source?: SourcePlanche }): ResultatReference =>
  modifierReference(m, id, (r) => {
    // (F19, lot 3) Une Planche reste une Planche (la même), à une version plus récente ; un fichier reste un fichier.
    if ((r.source !== undefined) !== (v.source !== undefined) || (v.format !== undefined && (v.format === "planche") !== (r.format === "planche"))) return "fichier";
    if (r.source && v.source && (!estSourcePlanche(v.source) || v.source.planche !== r.source.planche || v.source.version <= r.source.version)) return "fichier";
    if (!estFichierReference(v.fichier) || v.fichier.empreinte === r.fichier.empreinte || !Number.isInteger(v.triangles) || v.triangles < 0) return "fichier";
    if (!estEchelle(v.echelle)) return "echelle";
    if (!estDate(v.date)) return "date";
    if (v.format !== undefined && !estFormatReference(v.format)) return "fichier";
    // Fiche d'un format inconnu de cette version : un nouveau fichier doit dire son format (lu par cette version).
    if (v.format === undefined && !estFormatReference(r.format)) return "fichier";
    // (Étape 7f) Un nuage reste un nuage, un maillage un maillage : le fichier nouveau dit lequel il est.
    if ((v.nuage !== undefined) !== (r.nuage !== undefined) || (v.nuage !== undefined && (!Number.isInteger(v.nuage.points) || v.nuage.points <= 0))) return "fichier";
    // Le format (et l'axe vertical) suit le nouveau fichier : la relecture à l'ouverture emploie le bon lecteur.
    const { axe: _ancien, nuage: _nuage, ...base } = r;
    const axe = v.axe ?? r.axe;
    const n: Reference = { ...base, ...(axe === "y" ? { axe: "y" as const } : {}), ...(v.nuage ? { nuage: { points: v.nuage.points } } : {}), ...(v.source ? { source: { planche: v.source.planche, version: v.source.version, modifieLe: v.source.modifieLe, ...(v.source.extraite ? { extraite: true as const } : {}) } } : {}), nom: v.nom.trim().slice(0, NOM_REFERENCE_MAX) || r.nom, format: v.format ?? r.format, fichier: v.fichier, echelle: v.echelle, triangles: v.triangles, chargeLe: v.date, version: r.version + 1 };
    // Revue #771 (Codex B) : la fiche écrite doit être relue par le lecteur (paire format/nuage comprise), sinon la
    // réouverture refuserait la Planche. Contrôlé avant d'écrire.
    return estReference(r.id, n) ? n : "fichier";
  }, false);

export const deplacerReference = (m: Modele, id: Id, placement: PlacementReference): ResultatReference => modifierReference(m, id, (r) => (estPlacementReference(placement) ? { ...r, placement } : "position"), true);
export const verrouillerReference = (m: Modele, id: Id, verrouille: boolean): ResultatReference => modifierReference(m, id, (r) => ({ ...r, verrouille }), false);
export const afficherReference = (m: Modele, id: Id, visible: boolean): ResultatReference => modifierReference(m, id, (r) => ({ ...r, visible }), false);
export const reglerOpaciteReference = (m: Modele, id: Id, opacite: number): ResultatReference => modifierReference(m, id, (r) => (fini(opacite) && opacite >= 0.1 && opacite <= 1 ? { ...r, opacite } : "opacite"), false);
export const reglerTolerance = (m: Modele, id: Id, tolerance: number | null): ResultatReference => modifierReference(m, id, (r) => (estTolerance(tolerance) ? { ...r, tolerance } : "tolerance"), false);

export function supprimerReference(m: Modele, id: Id): ResultatReference {
  if (!m.annotations?.references?.[id]) return { ok: false, erreur: "absent" };
  return { ok: true, modele: modifierAnnotations(m, (a) => void delete a.references[id]).modele, id };
}

/** Point du fichier (unité du fichier) → point du projet (m) : échelle, rotation autour de la verticale, translation. */
export function versProjet(r: Pick<Reference, "echelle" | "placement">, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(r.placement.rotation);
  const s = Math.sin(r.placement.rotation);
  const X = x * r.echelle;
  const Y = y * r.echelle;
  return [r.placement.x + c * X - s * Y, r.placement.y + s * X + c * Y, r.placement.z + z * r.echelle];
}

// --- Contrôle de récolement --------------------------------------------------------------------------------------------

/** Sommets du dessin à contrôler (monde, m) : sommets de la géométrie libre et des objets visibles, sans doublon (0,1 mm). */
export function sommetsDuDessin(m: Modele): [number, number, number][] {
  const vus = new Set<string>();
  const sortie: [number, number, number][] = [];
  const ajouter = (x: number, y: number, z: number): void => {
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    if (vus.has(k)) return;
    vus.add(k);
    sortie.push([x, y, z]);
  };
  for (const s of Object.values(m.racine.sommets)) ajouter(s.position.x, s.position.y, s.position.z);
  // Sommets des groupes et composants visibles (arêtes sans face comprises), dans leur repère monde composé.
  const parcourir = (ctx: Contexte, parent: Matrice4 | null, prof: number): void => {
    if (prof > 32) return;
    for (const o of Object.values(ctx.occurrences)) {
      if (o.masquee) continue;
      const def = m.definitions[o.definition];
      if (!def) continue;
      const monde = parent ? composer(parent, o.transformation) : o.transformation;
      for (const s of Object.values(def.contenu.sommets)) {
        const p = appliquer(monde, s.position);
        ajouter(p.x, p.y, p.z);
      }
      parcourir(def.contenu, monde, prof + 1);
    }
  };
  parcourir(m.racine, null, 0);
  for (const mm of maillagesPlanche(m)) for (let i = 0; i + 2 < mm.positions.length; i += 3) ajouter(mm.positions[i]!, mm.positions[i + 1]!, mm.positions[i + 2]!);
  return sortie;
}

// Le rendu utilise toujours le tableau Float32. Le visa doit pouvoir lire
// les coordonnées du fichier, même si le décalage cadastral a déplacé une
// arête mince à l'affichage. Les deux lecteurs reconstruisent ce même couple.
const coordonneesSource = Symbol("coordonnées source de la référence");
type PositionsReference = Float32Array & { readonly [coordonneesSource]?: Float64Array };

/** Le clonage structuré d'un tableau typé ne conserve pas ses propriétés Symbol.
 * Un message sans indication de précision n'est jamais supposé exact. */
export type PrecisionReference =
  | { readonly precision: "exacte"; readonly source: null }
  | { readonly precision: "double"; readonly source: Float64Array };

export function precisionReference(positions: PositionsReference): PrecisionReference {
  const source = positions[coordonneesSource];
  return source ? { precision: "double", source } : { precision: "exacte", source: null };
}

function sourceConcordante(positions: ArrayLike<number>, source: Float64Array): boolean {
  return source.length === positions.length &&
    source.every((v,i) => Number.isFinite(v) && Math.fround(v) === positions[i]);
}

function associerSource(positions: Float32Array, source: Float64Array): void {
  Object.defineProperty(positions, coordonneesSource, { value: source });
}

/** Vérifier le message avant de rendre les coordonnées accessibles au visa. */
export function recevoirPositionsReference(message: PrecisionReference & {
  readonly positions: Float32Array; readonly triangles: number;
}): PositionsReference | null {
  const { positions, triangles, precision, source } = message;
  if (!(positions instanceof Float32Array) || !(positions.buffer instanceof ArrayBuffer) ||
      !Number.isSafeInteger(triangles) || triangles <= 0 || positions.length !== triangles * 9 ||
      !positions.every(Number.isFinite)) return null;
  if (precision === "exacte") return source === null ? positions : null;
  if (precision !== "double" || !(source instanceof Float64Array) ||
      !(source.buffer instanceof ArrayBuffer) || source.buffer === positions.buffer ||
      !sourceConcordante(positions, source)) return null;
  associerSource(positions, source);
  return positions;
}

/** Triangles de la référence en coordonnées du projet (9 nombres par triangle), d'après ceux du fichier. */
export function trianglesAuProjet(r: Pick<Reference, "echelle" | "placement">, positions: ArrayLike<number>): Float64Array {
  const source = positions instanceof Float32Array ? (positions as PositionsReference)[coordonneesSource] : undefined;
  const sortie = new Float64Array(positions.length - (positions.length % 3));
  // Si un appelant a modifié le tampon, ne jamais réutiliser sa source périmée.
  const coords = source && sourceConcordante(positions, source) ? source : positions;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const [x, y, z] = versProjet(r, coords[i]!, coords[i + 1]!, coords[i + 2]!);
    sortie[i] = x;
    sortie[i + 1] = y;
    sortie[i + 2] = z;
  }
  return sortie;
}

type V = readonly [number, number, number];

function difference(u: V, v: V): V {
  return [u[0]-v[0], u[1]-v[1], u[2]-v[2]];
}
function scalaire(u: V, v: V): number {
  return u[0]*v[0] + u[1]*v[1] + u[2]*v[2];
}
function vectoriel(u: V, v: V): V {
  return [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
}
function distanceSegment(relatif: V, cote: V): number {
  const carre = scalaire(cote,cote);
  const t = carre === 0 ? 0 : Math.max(0,Math.min(1,scalaire(relatif,cote)/carre));
  return Math.hypot(relatif[0]-t*cote[0], relatif[1]-t*cote[1], relatif[2]-t*cote[2]);
}
function precede(u: V, v: V): boolean {
  return u[0] !== v[0] ? u[0] < v[0] : u[1] !== v[1] ? u[1] < v[1] : u[2] < v[2];
}

function memeSommet(p: V, q: V): boolean {
  return p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
}

/** Les trois demi-plans des arêtes testent la projection orthogonale sans
 * diviser par un déterminant de Gram presque nul sur une face mince. */
export function distancePointTriangle(p: V, a: V, b: V, c: V): number {
  // Éviter le résidu de projection à un sommet exact, même si une arête
  // est réduite à ce point. Aucun arrondi des distances voisines.
  if (memeSommet(p,a) || memeSommet(p,b) || memeSommet(p,c)) return 0;
  // Le même ordre de calcul dans les six permutations, y compris sur les bords.
  if (precede(b,a)) [a,b]=[b,a];
  if (precede(c,a)) [a,c]=[c,a];
  if (precede(c,b)) [b,c]=[c,b];
  const ab=difference(b,a), bc=difference(c,b), ca=difference(a,c);
  const ap=difference(p,a), bp=difference(p,b), cp=difference(p,c);
  const normale=vectoriel(ab,difference(c,a));
  const norme=Math.hypot(...normale);
  if (norme>0 && scalaire(vectoriel(ab,ap),normale)>=0
      && scalaire(vectoriel(bc,bp),normale)>=0 && scalaire(vectoriel(ca,cp),normale)>=0) {
    return Math.abs(scalaire(ap,normale))/norme;
  }
  return Math.min(distanceSegment(ap,ab),distanceSegment(bp,bc),distanceSegment(cp,ca));
}

export interface EcartRecolement {
  /** Indice du point contrôlé. */
  readonly point: number;
  /** Distance à la référence (m). */
  readonly ecart: number;
}

export interface ResultatRecolement {
  readonly points: number;
  /** Plus grand et moyen des écarts (m) ; null sans point ou sans triangle. */
  readonly max: number | null;
  readonly moyen: number | null;
  /** Points au-delà de la tolérance, du plus grand écart au plus petit ; null = tolérance non déclarée (rien n'est jugé). */
  readonly horsTolerance: readonly EcartRecolement[] | null;
}

/**
 * Écart de chaque point à la référence (triangles en coordonnées du projet, 9 nombres par triangle). Grille régulière :
 * chaque triangle est rangé dans les cellules de sa boîte, et la recherche s'élargit par anneaux jusqu'à ce que l'anneau
 * suivant ne puisse plus contenir de triangle plus proche (distance exacte, pas d'approximation).
 */
export function controlerRecolement(points: readonly V[], triangles: ArrayLike<number>, tolerance: number | null, relever?: (point: number, distance: number) => void): ResultatRecolement {
  const nt = Math.floor(triangles.length / 9);
  if (points.length === 0 || nt === 0) return { points: points.length, max: null, moyen: null, horsTolerance: tolerance === null ? null : [] };
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nt * 9; i++) {
    const k = i % 3;
    const v = triangles[i]!;
    if (v < min[k]!) min[k] = v;
    if (v > max[k]!) max[k] = v;
  }
  const etendue = Math.max(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!, 1e-9);
  const n = Math.max(1, Math.min(64, Math.round(Math.cbrt(nt))));
  const cote = etendue / n;
  const cellule = (v: number, k: number) => Math.max(0, Math.min(n - 1, Math.floor((v - min[k]!) / cote)));
  const grille = new Map<number, number[]>();
  const cle = (i: number, j: number, k: number) => (i * n + j) * n + k;
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    const lo = [0, 1, 2].map((k) => cellule(Math.min(triangles[o + k]!, triangles[o + 3 + k]!, triangles[o + 6 + k]!), k));
    const hi = [0, 1, 2].map((k) => cellule(Math.max(triangles[o + k]!, triangles[o + 3 + k]!, triangles[o + 6 + k]!), k));
    for (let i = lo[0]!; i <= hi[0]!; i++) for (let j = lo[1]!; j <= hi[1]!; j++) for (let k = lo[2]!; k <= hi[2]!; k++) {
      const c = cle(i, j, k);
      const l = grille.get(c);
      if (l) l.push(t);
      else grille.set(c, [t]);
    }
  }
  const tri = (t: number): [V, V, V] => {
    const o = t * 9;
    return [[triangles[o]!, triangles[o + 1]!, triangles[o + 2]!], [triangles[o + 3]!, triangles[o + 4]!, triangles[o + 5]!], [triangles[o + 6]!, triangles[o + 7]!, triangles[o + 8]!]];
  };
  const ecarts: number[] = [];
  for (const p of points) {
    const c = [0, 1, 2].map((k) => Math.floor((p[k]! - min[k]!) / cote));
    // Point hors de la grille : les anneaux plus petits que `debut` n'ont aucune cellule.
    const debut = Math.max(0, ...c.map((x) => Math.max(-x, x - (n - 1))));
    let meilleur = Infinity;
    const vus = new Set<number>();
    for (let r = debut; r <= debut + n; r++) {
      // Tout triangle d'un anneau r est à au moins (r − 1)·cote du point.
      if (meilleur < Infinity && (r - 1) * cote > meilleur) break;
      const bornes = [0, 1, 2].map((q) => [Math.max(0, c[q]! - r), Math.min(n - 1, c[q]! + r)] as const);
      for (let i = bornes[0]![0]; i <= bornes[0]![1]; i++) for (let j = bornes[1]![0]; j <= bornes[1]![1]; j++) for (let k = bornes[2]![0]; k <= bornes[2]![1]; k++) {
        if (Math.max(Math.abs(i - c[0]!), Math.abs(j - c[1]!), Math.abs(k - c[2]!)) !== r) continue;
        for (const t of grille.get(cle(i, j, k)) ?? []) {
          if (vus.has(t)) continue;
          vus.add(t);
          const [a, b, cc] = tri(t);
          const d = distancePointTriangle(p, a, b, cc);
          if (d < meilleur) meilleur = d;
        }
      }
    }
    relever?.(ecarts.length, meilleur);
    ecarts.push(meilleur);
  }
  const somme = ecarts.reduce((s, x) => s + x, 0);
  return {
    points: points.length,
    max: ecarts.reduce((a, b) => Math.max(a, b)),
    moyen: somme / ecarts.length,
    horsTolerance: tolerance === null ? null : ecarts.map((ecart, point) => ({ point, ecart })).filter((x) => x.ecart > tolerance).sort((a, b) => b.ecart - a.ecart),
  };
}

// Même origine lexicographique pour toutes les permutations. Échanger les
// deux autres sommets inverse seulement le signe de chaque déterminant.
function avant(t:ArrayLike<number>,a:number,b:number):boolean {
  for(let d=0;d<3;d++) if(t[a+d]!==t[b+d]) return t[a+d]!<t[b+d]!;
  return false;
}

// Incertitude de lecture des deux coordonnées d'une différence locale.
// Les erreurs des soustractions et produits sont comptées séparément.
function erreurSource(x:number, origine:number):number {
  return Number.EPSILON*(Math.abs(x)+Math.abs(origine));
}
function erreurProduit(a:number,b:number,ea:number,eb:number):number {
  return Math.abs(a)*eb + Math.abs(b)*ea + ea*eb;
}
function composanteFiable(a:number,b:number,c:number,d:number,
  ea:number,eb:number,ec:number,ed:number):boolean {
  const p=a*b, q=c*d;
  const source=erreurProduit(a,b,ea,eb)+erreurProduit(c,d,ec,ed);
  // Deux différences par produit, un produit puis la soustraction finale.
  const calcul=4*Number.EPSILON*(Math.abs(p)+Math.abs(q));
  return Math.abs(p-q)>source+calcul;
}

/** Contrôle à la source puis sur les valeurs effectivement stockées en Float32. */
export function triangleAvecAire(t:ArrayLike<number>,i:number,j=i+3,k=i+6):boolean {
  if(avant(t,j,i)) [i,j]=[j,i];
  if(avant(t,k,i)) [i,k]=[k,i];
  const x=t[i]!,y=t[i+1]!,z=t[i+2]!;
  const ax=t[j]!-x,ay=t[j+1]!-y,az=t[j+2]!-z;
  const bx=t[k]!-x,by=t[k+1]!-y,bz=t[k+2]!-z;
  if(!Number.isFinite(ax)||!Number.isFinite(ay)||!Number.isFinite(az)
    ||!Number.isFinite(bx)||!Number.isFinite(by)||!Number.isFinite(bz)) return false;
  // Même origine locale pour les deux côtés. Propager aussi la précision
  // absolue des sommets avant recentrage (p. ex. abscisses cadastrales).
  const eax=erreurSource(t[j]!,x), eay=erreurSource(t[j+1]!,y), eaz=erreurSource(t[j+2]!,z);
  const ebx=erreurSource(t[k]!,x), eby=erreurSource(t[k+1]!,y), ebz=erreurSource(t[k+2]!,z);
  return composanteFiable(ay,bz,az,by,eay,ebz,eaz,eby)
    || composanteFiable(az,bx,ax,bz,eaz,ebx,eax,ebz)
    || composanteFiable(ax,by,ay,bx,eax,eby,eay,ebx);
}

/**
 * Triangles d'une maquette lue (unité du fichier), 9 nombres par triangle, triangles d'indice invalide ignorés. Rien
 * n'est fusionné : c'est la géométrie que la vue dessine d'un bloc.
 */
export function positionsReference(maillages: readonly { readonly positions: readonly number[]; readonly triangles: readonly number[] }[]): { readonly positions: PositionsReference; readonly triangles: number } {
  let n = 0;
  for (const m of maillages) n += Math.floor(m.triangles.length / 3);
  const sortie = new Float32Array(n * 9);
  let source: Float64Array | undefined;
  let k = 0;
  for (const m of maillages) {
    const s = m.positions.length / 3;
    for (let t = 0; t + 2 < m.triangles.length; t += 3) {
      const idx = [m.triangles[t]!, m.triangles[t + 1]!, m.triangles[t + 2]!];
      if (idx.some((i) => !Number.isInteger(i) || i < 0 || i >= s)) continue;
      // L’arrondi en Float32 peut aussi créer une aire sur une face alignée.
      if (!triangleAvecAire(m.positions,idx[0]!*3,idx[1]!*3,idx[2]!*3)) continue;
      const debut = k;
      let arrondi = false;
      for (const i of idx) {
        for (let d=0;d<3;d++) {
          const valeur=m.positions[i*3+d]!;
          sortie[k]=valeur;
          if (sortie[k]!==valeur) arrondi=true;
          k++;
        }
      }
      if (!triangleAvecAire(sortie,debut)) {
        k=debut;
        continue;
      }
      // Seules les faces conservées peuvent nécessiter un second tampon.
      if (!source && arrondi) {
        source=new Float64Array(sortie.length);
        source.set(sortie.subarray(0,debut));
      }
      if (source) {
        let index=debut;
        for (const i of idx) for (let d=0;d<3;d++) source[index++]=m.positions[i*3+d]!;
      }
    }
  }
  const positions = k === sortie.length ? sortie : sortie.slice(0,k);
  if (source && k) associerSource(positions, k === source.length ? source : source.slice(0,k));
  return { positions, triangles: k / 9 };
}
