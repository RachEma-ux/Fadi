/**
 * Locaux (pièces) de la Planche (cas 4 du catalogue des extensions, étape 3 : D9-F10-016). Pur : ni React, ni DOM.
 *
 * Un local (`annotations.locaux`, préfixe « l ») porte numéro, nom et usage, et s'appuie sur une face de sol
 * horizontale de la racine ou d’un support IFC isolé. Tout le reste est **calculé** à chaque lecture depuis la géométrie, donc suit les parois
 * quand elles bougent :
 * - surface nette (trous déduits), périmètre du contour extérieur, centre de l'étiquette ;
 * - niveau : celui dont l'altitude est celle de la face (au millimètre), sinon aucun ;
 * - hauteur sous plafond : déclarée si elle l'est, sinon mesurée jusqu'à la face horizontale de la racine la plus
 *   proche au-dessus du centre, sinon « non évaluée » ; volume = surface × hauteur, sinon non évalué.
 * Une face disparue (fusionnée, effacée) donne un « contour ouvert » ; une face inclinée, un contour « non horizontal » :
 * jamais une surface fausse. Création, modification et suppression : un pas d'annulation chacune.
 */
import { sha256Hex } from "./empreinte.js";
import type { Local, Niveau } from "./annotations.js";
import { estRigide } from "./formats-3d.js";
import { appliquer, IDENTITE, transformerNormale, type Face, type Id, type Modele, boiteOccurrence, modifierAnnotations, newell, positionsFace } from "./geometrie-libre.js";
import { etageVoisin, niveauxTries } from "./niveaux.js";
import { rayonFace, scene } from "./outils/selection.js";
import { type Vec3, len } from "./vecteur.js";
import { modeleCompte } from "./variantes-vue.js";

/** Longueurs maximales (choix Fadi : tiennent dans une ligne du panneau et une étiquette). */
export const NUMERO_LOCAL_MAX = 12;
export const NOM_LOCAL_MAX = 60;
/** Tolérance d'horizontalité (|n·z| ≥ 1 − ε) et de rattachement au niveau (m). */
const EPS_HORIZONTAL = 1e-6;
const EPS_NIVEAU = 1e-3;

export type ErreurLocal = "numero" | "numero-pris" | "nom" | "usage" | "hauteur" | "face" | "face-prise" | "absent" | "faux-plafond";
export type EtatLocal = "ferme" | "contour-ouvert" | "contour-modifie" | "non-horizontal";

export interface MesureLocal {
  readonly local: Local;
  readonly etat: EtatLocal;
  /** m² ; `null` si le contour n'est pas fermé et horizontal. */
  readonly surface: number | null;
  readonly perimetre: number | null;
  readonly altitude: number | null;
  readonly centre: Vec3 | null;
  readonly niveau: Niveau | null;
  /** Hauteur sous plafond retenue et son origine ; `null` = non évaluée. */
  readonly hauteur: number | null;
  readonly origineHauteur: "declaree" | "mesuree" | null;
  readonly volume: number | null;
  /** (Lot C1, étape 1b) Épaisseur de la dalle du niveau au-dessus, lue sur l'objet dalle rattaché ; `null` = non évaluée. */
  readonly dalle: number | null;
  /** (Lot C1, étape 1b) Hauteur libre : brut au-dessus − dalle − faux plafond − sol fini ; `null` = non évaluée. */
  readonly hauteurLibre: number | null;
}

export interface SaisieLocal {
  readonly numero: string;
  readonly nom: string;
  readonly usage: string;
  readonly hauteur: string;
}

export interface ValeursLocal {
  readonly numero: string;
  readonly nom: string;
  readonly usage?: string;
  readonly hauteur?: number;
}

export type ResultatLocal = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurLocal };

const refus = (erreur: ErreurLocal): ResultatLocal => ({ ok: false, erreur });
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const texte = (v: unknown, max: number, vide: boolean): v is string => typeof v === "string" && v.length <= max && (vide || v.trim() !== "");

/** Local reçu (document, delta) : jamais cru sur parole. */
export function estLocal(id: Id, v: unknown): v is Local {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const l = v as Record<string, unknown>;
  const source = l["ifc"];
  if (source !== undefined) {
    if (!source || typeof source !== "object") return false;
    const s = source as Record<string, unknown>;
    const support = s["support"] as Record<string, unknown> | undefined;
    if (support !== undefined) {
      const hash = (x: unknown) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
      if (!support || !texte(support["occurrence"], Infinity, false) || !texte(support["definition"], Infinity, false)
        || !["empreinte","fichier"].every(k => support[k] === undefined || hash(support[k]))
        || (support["brutes"] !== undefined && (!Array.isArray(support["brutes"])
          || !support["brutes"].length || !support["brutes"].every(b => Array.isArray(b) && b.length >= 3
            && b.every(p => p && fini(p.x) && fini(p.y) && fini(p.z)))))) return false;
    }
    const guid = (x: unknown) => typeof x === "string" && /^[0-3][0-9A-Za-z_$]{21}$/.test(x);
    const references = [s["reference"], s["referenceEtage"], s["referenceRelation"]];
    if (s["classe"] !== "IFCSPACE" || !guid(s["globalId"]) || !guid(s["etageGlobalId"]) ||
        s["globalId"] === s["etageGlobalId"] || !texte(s["niveauId"], Infinity, false) ||
        new Set(references).size !== 3 || !references.every(ref => Number.isSafeInteger(ref) && Number(ref) > 0) ||
        (s["coteImportee"] !== null && !fini(s["coteImportee"])) || (s["coteSource"] !== null && !fini(s["coteSource"])) ||
        !["name", "longName", "code", "numero"].every(k => s[k] === null || typeof s[k] === "string") ||
        !["aireDeclaree", "aireNette", "hauteur"].every(k => s[k] === null || (fini(s[k]) && s[k] >= 0)) ||
        s["hauteur"] === 0 || (l["numero"] === "" && s["numero"] !== null) ||
        (l["nom"] === "" && String(s["longName"] ?? "").trim())) return false;
  }
  return l["id"] === id && texte(l["numero"], NUMERO_LOCAL_MAX, source !== undefined && l["numero"] === "") && texte(l["nom"], NOM_LOCAL_MAX, source !== undefined && l["nom"] === "") && (l["usage"] === undefined || texte(l["usage"], NOM_LOCAL_MAX, false)) && typeof l["face"] === "string" && l["face"] !== "" && (l["hauteur"] === undefined || (fini(l["hauteur"]) && l["hauteur"] > 0)) && (l["fauxPlafond"] === undefined || (fini(l["fauxPlafond"]) && l["fauxPlafond"] >= 0));
}

/** Saisie du panneau lue (virgule ou point) ; le premier champ refusé est nommé, rien n'est corrigé en silence. */
export function lireSaisieLocal(s: SaisieLocal): { readonly valeurs: ValeursLocal } | { readonly erreur: ErreurLocal } {
  const numero = s.numero.trim();
  if (numero === "" || numero.length > NUMERO_LOCAL_MAX) return { erreur: "numero" };
  const nom = s.nom.trim();
  if (nom === "" || nom.length > NOM_LOCAL_MAX) return { erreur: "nom" };
  const usage = s.usage.trim();
  if (usage.length > NOM_LOCAL_MAX) return { erreur: "usage" };
  let hauteur: number | undefined;
  if (s.hauteur.trim() !== "") {
    const h = Number(s.hauteur.trim().replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(h) || h <= 0) return { erreur: "hauteur" };
    hauteur = h;
  }
  return { valeurs: { numero, nom, ...(usage ? { usage } : {}), ...(hauteur !== undefined ? { hauteur } : {}) } };
}

/** Locaux du document, triés par numéro (ordre naturel : « 2 » avant « 10 »). */
export function locauxTries(m: Modele): Local[] {
  return Object.values(m.annotations?.locaux ?? {}).sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }) || a.id.localeCompare(b.id));
}

const horizontale = (f: Face): boolean => Math.abs(f.normale.z) >= 1 - EPS_HORIZONTAL;

/** Le point (x, y) est-il dans le polygone (projection en plan) ? Règle pair-impair. */
function dansPolygone(x: number, y: number, p: readonly Vec3[]): boolean {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

const dansFace = (x: number, y: number, pos: { exterieur: Vec3[]; trous: Vec3[][] }): boolean => dansPolygone(x, y, pos.exterieur) && !pos.trous.some((t) => dansPolygone(x, y, t));

/** Point intérieur pour l'étiquette : centre de gravité du contour s'il est dans la face, sinon un sommet décalé. */
function centreEtiquette(pos: { exterieur: Vec3[]; trous: Vec3[][] }, z: number): Vec3 {
  let a = 0;
  let cx = 0;
  let cy = 0;
  const p = pos.exterieur;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const k = p[j]!.x * p[i]!.y - p[i]!.x * p[j]!.y;
    a += k;
    cx += (p[j]!.x + p[i]!.x) * k;
    cy += (p[j]!.y + p[i]!.y) * k;
  }
  if (Math.abs(a) > 1e-12) {
    const c = { x: cx / (3 * a), y: cy / (3 * a), z };
    if (dansFace(c.x, c.y, pos)) return c;
  }
  // Contour concave ou percé au centre : milieu d'une corde intérieure partant du premier sommet.
  for (let i = 2; i < p.length; i++) {
    const c = { x: (p[0]!.x + p[1]!.x + p[i]!.x) / 3, y: (p[0]!.y + p[1]!.y + p[i]!.y) / 3, z };
    if (dansFace(c.x, c.y, pos)) return c;
  }
  return { x: p[0]!.x, y: p[0]!.y, z };
}

/**
 * Hauteur mesurée : distance jusqu'à la face horizontale de la racine la plus proche au-dessus du point ; `null` sinon.
 * Une face masquée compte : masquer le plafond pour voir le plan ne change ni la hauteur ni le volume du local.
 */
export function hauteurMesuree(m: Modele, point: Vec3, sauf: Id): number | null {
  const c = m.racine;
  let meilleure: number | null = null;
  for (const f of Object.values(c.faces)) {
    if (f.id === sauf || !horizontale(f)) continue;
    const pos = positionsFace(c, f);
    const z = pos.exterieur[0]?.z;
    if (z === undefined || z <= point.z + EPS_NIVEAU) continue;
    if (dansFace(point.x, point.y, pos) && (meilleure === null || z - point.z < meilleure)) meilleure = z - point.z;
  }
  return meilleure;
}

// ---------------------------------------------------------------- Hauteur libre (cas 4, lot C1, étape 1b, D4-F5-041)

/** Tolérance (m) entre le dessus d'un objet dalle et l'altitude brute du niveau auquel il est rattaché. */
const EPS_DALLE = 5e-3;

type Boite = ReturnType<typeof boiteOccurrence>;
type FaceScene = Extract<ReturnType<typeof scene>[number], { genre: "face" }>;
/**
 * Lectures d'un même dessin, faites une fois pour tous ses locaux : boîte de chaque objet de la racine et faces de la scène
 * par objet de la racine (dans l'ordre de la scène). Le dessin est figé : mêmes valeurs qu'à chaque lecture.
 */
const dallesLues = new WeakMap<Modele, { boite: (id: Id) => Boite; faces: (id: Id) => readonly FaceScene[] }>();
function lectureDalles(m: Modele): { boite: (id: Id) => Boite; faces: (id: Id) => readonly FaceScene[] } {
  let r = dallesLues.get(m);
  if (r) return r;
  const boites = new Map<Id, Boite>();
  let parObjet: Map<Id, FaceScene[]> | null = null;
  r = {
    boite: (id) => {
      if (!boites.has(id)) boites.set(id, boiteOccurrence(m, id));
      return boites.get(id)!;
    },
    faces: (id) => {
      if (!parObjet) {
        parObjet = new Map();
        for (const el of scene(m)) {
          if (el.genre !== "face" || el.chemin[0] === undefined) continue;
          const l = parObjet.get(el.chemin[0]);
          if (l) l.push(el);
          else parObjet.set(el.chemin[0], [el]);
        }
      }
      return parObjet.get(id) ?? [];
    },
  };
  dallesLues.set(m, r);
  return r;
}

/**
 * Épaisseur de la dalle d'un niveau au droit d'un point : lue sur l'objet (groupe ou composant de la racine) rattaché à ce
 * niveau dont le dessus est à l'altitude brute du niveau et dont une face couvre réellement le point (trémie, dalle
 * concave ou en morceaux comprises) ; épaisseur = dessus − dessous
 * de sa boîte. Plusieurs objets : la plus forte épaisseur. Aucun objet : `null` (non évaluée), jamais supposée.
 */
export function epaisseurDalle(m: Modele, niveau: Niveau, point: { readonly x: number; readonly y: number }): number | null {
  let e: number | null = null;
  const lu = lectureDalles(m);
  for (const o of Object.values(m.racine.occurrences)) {
    if (o.niveau !== niveau.id) continue;
    const b = lu.boite(o.id);
    if (!b || Math.abs(b.max.z - niveau.altitude) > EPS_DALLE || b.max.z - b.min.z <= EPS_DALLE) continue;
    if (point.x < b.min.x || point.x > b.max.x || point.y < b.min.y || point.y > b.max.y) continue;
    // La boîte ne suffit pas (dalle concave, trémie, morceaux disjoints) : une face de l'objet doit couvrir le point.
    const rayon = { origine: { x: point.x, y: point.y, z: b.max.z + 1 }, direction: { x: 0, y: 0, z: -1 } };
    if (!lu.faces(o.id).some((el) => rayonFace(rayon, el) !== null)) continue;
    const ep = b.max.z - b.min.z;
    if (e === null || ep > e) e = ep;
  }
  return e === null ? null : Math.round(e * 1e9) / 1e9;
}

/**
 * Hauteur libre d'un local : brut du niveau au-dessus − dalle (lue sur l'objet) − faux plafond (saisi au local) − sol fini
 * (saisi au niveau du local). Une seule donnée absente rend la hauteur « non évaluée » ; aucune hauteur minimale n'est
 * contrôlée ici.
 */
function hauteurLibreDe(m: Modele, l: Local, niveau: Niveau | null, centre: Vec3): { readonly dalle: number | null; readonly hauteurLibre: number | null } {
  const idDessus = niveau ? etageVoisin(m, niveau.id, 1) : null;
  const dessus = idDessus ? (m.annotations?.niveaux?.[idDessus] ?? null) : null;
  const dalle = dessus ? epaisseurDalle(m, dessus, centre) : null;
  if (!niveau || !dessus || dalle === null || l.fauxPlafond === undefined || niveau.solFini === undefined) return { dalle, hauteurLibre: null };
  return { dalle, hauteurLibre: Math.round((dessus.altitude - niveau.altitude - dalle - l.fauxPlafond - niveau.solFini) * 1e9) / 1e9 };
}

/** Saisie de l'épaisseur de faux plafond (virgule ou point) ; vide = non saisie (`null`). */
export function lireFauxPlafond(s: string): { readonly fauxPlafond: number | null } | { readonly erreur: ErreurLocal } {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return { fauxPlafond: null };
  const n = Number(t);
  return !Number.isFinite(n) || n < 0 ? { erreur: "faux-plafond" } : { fauxPlafond: n };
}

/** Règle l'épaisseur de faux plafond d'un local (`null` = non saisie), un pas d'historique. */
export function modifierFauxPlafond(m: Modele, id: Id, fauxPlafond: number | null): ResultatLocal {
  const l = m.annotations?.locaux?.[id];
  if (!l) return refus("absent");
  if (fauxPlafond !== null && (!Number.isFinite(fauxPlafond) || fauxPlafond < 0)) return refus("faux-plafond");
  if ((l.fauxPlafond ?? null) === fauxPlafond) return { ok: true, modele: m, id };
  const modele = modifierAnnotations(m, (a) => {
    const { fauxPlafond: _ancien, ...reste } = l;
    a.locaux[id] = fauxPlafond === null ? reste : { ...reste, fauxPlafond };
  }).modele;
  return { ok: true, modele, id };
}

export function empreinteSolIfc(pos: ReturnType<typeof positionsFace>) {
  return sha256Hex(JSON.stringify([pos.exterieur, ...pos.trous].map(b => b.map(p => [p.x,p.y,p.z]))));
}

/**
 * Sol d'un local importé, tant que sa forme est celle du fichier : il suit un déplacement ou une rotation. Changé
 * d'échelle, retourné en miroir, déformé ou retiré, il ne justifie plus les quantités de la source : `null`.
 */
export function solLocalIfc(m: Modele, l: Local) {
  const s = l.ifc?.support;
  if (!s) return null;
  const o = m.racine.occurrences[s.occurrence];
  const c = m.definitions[s.definition]?.contenu;
  const f = c?.faces[l.face];
  if (!o || o.definition !== s.definition || !c || !f || !s.empreinte || Object.keys(c.faces).length !== 1
      || Object.keys(c.occurrences).length || !estRigide(o.transformation)) return null;
  const forme = positionsFace(c,f);
  if (empreinteSolIfc(forme) !== s.empreinte) return null;
  if (IDENTITE.every((v,i) => o.transformation[i] === v)) return { f, forme, pos: forme };
  const poser = (b: readonly Vec3[]) => b.map(p => appliquer(o.transformation,p));
  return { f: { ...f, normale: transformerNormale(o.transformation,f.normale) }, forme,
    pos: { exterieur: poser(forme.exterieur), trous: forme.trous.map(poser) } };
}
/** Le sol importé est toujours là, mais ce n'est plus celui du fichier. */
const solModifie = (m: Modele, l: Local) => {
  const s = l.ifc?.support;
  return !!s && m.racine.occurrences[s.occurrence]?.definition === s.definition;
};
/** Contour du sol d'un local dans la Planche ; `null` s'il n'a plus de face lisible. */
export function solDuLocal(m: Modele, l: Local): { exterieur: Vec3[]; trous: Vec3[][] } | null {
  if (l.ifc?.support) return solLocalIfc(m,l)?.pos ?? null;
  const f = m.racine.faces[l.face];
  return f ? positionsFace(m.racine,f) : null;
}

/** Mesures d'un local d'après la géométrie courante. */
export function mesurerLocal(m: Modele, l: Local): MesureLocal {
  const vide = { surface: null, perimetre: null, altitude: null, centre: null, niveau: null, volume: null, dalle: null, hauteurLibre: null } as const;
  const sol = l.ifc?.support ? solLocalIfc(m,l) : null;
  const f = l.ifc?.support ? sol?.f : m.racine.faces[l.face];
  const declaree = l.hauteur ?? null;
  if (!f) return { local: l, etat: solModifie(m,l) ? "contour-modifie" : "contour-ouvert", ...vide, hauteur: declaree, origineHauteur: declaree === null ? null : "declaree" };
  if (!horizontale(f)) return { local: l, etat: "non-horizontal", ...vide, hauteur: declaree, origineHauteur: declaree === null ? null : "declaree" };
  const pos = sol?.pos ?? positionsFace(m.racine, f);
  // Un sol importé se mesure dans sa définition : le déplacer ne change pas sa surface, même d'un arrondi.
  const forme = sol?.forme ?? pos;
  const surface = len(newell(forme.exterieur)) / 2 - forme.trous.reduce((s, t) => s + len(newell(t)) / 2, 0);
  let perimetre = 0;
  for (let i = 0; i < pos.exterieur.length; i++) {
    const a = pos.exterieur[i]!;
    const b = pos.exterieur[(i + 1) % pos.exterieur.length]!;
    perimetre += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const altitude = pos.exterieur.reduce((s, p) => s + p.z, 0) / pos.exterieur.length;
  const centre = centreEtiquette(pos, altitude);
  // À la même altitude, l'étage du fichier l'emporte sur un homonyme.
  const niveaux = niveauxTries(m).filter((n) => Math.abs(n.altitude - altitude) <= EPS_NIVEAU);
  const niveau = niveaux.find((n) => n.id === l.ifc?.niveauId) ?? niveaux[0] ?? null;
  const mesuree = declaree === null && !l.ifc ? hauteurMesuree(m, centre, f.id) : null;
  const hauteur = declaree ?? mesuree;
  const libre = hauteurLibreDe(m, l, niveau, centre);
  return { local: l, etat: "ferme", surface, perimetre, altitude, centre, niveau, hauteur, origineHauteur: declaree !== null ? "declaree" : mesuree !== null ? "mesuree" : null, volume: hauteur === null ? null : surface * hauteur, ...libre };
}

/** Mesures des locaux de la base et de la variante active, par numéro ; total des surfaces des seuls locaux fermés. */
export function tableauLocaux(m: Modele): { readonly lignes: MesureLocal[]; readonly total: number; readonly evalues: number } {
  const vu = modeleCompte(m);
  const lignes = locauxTries(vu).map((l) => mesurerLocal(vu, l));
  const fermes = lignes.filter((l) => l.surface !== null);
  return { lignes, total: fermes.reduce((s, l) => s + l.surface!, 0), evalues: fermes.length };
}

/** Partagé entre tous ses lecteurs : lignes figées. */
type TableauGarde = Omit<ReturnType<typeof tableauLocaux>, "lignes"> & { readonly lignes: readonly MesureLocal[] };
const tableauxGardes = new WeakMap<Modele, TableauGarde>();

/**
 * Le même tableau, calculé une fois par dessin : la clé est le modèle lui-même, qu'aucune opération ne modifie sur place
 * (une modification, une annulation ou la vue éclatée en donnent un autre). Pour l'affichage, qui le relit sans cesse.
 */
export function tableauLocauxGarde(m: Modele): TableauGarde {
  let r = tableauxGardes.get(m);
  if (!r) {
    const t = tableauLocaux(m);
    tableauxGardes.set(m, (r = { ...t, lignes: Object.freeze(t.lignes) }));
  }
  return r;
}

function valider(m: Modele, v: ValeursLocal, sauf?: Id): ErreurLocal | null {
  if (!texte(v.numero, NUMERO_LOCAL_MAX, false)) return "numero";
  if (!texte(v.nom, NOM_LOCAL_MAX, false)) return "nom";
  if (v.usage !== undefined && !texte(v.usage, NOM_LOCAL_MAX, false)) return "usage";
  if (v.hauteur !== undefined && !(fini(v.hauteur) && v.hauteur > 0)) return "hauteur";
  const cle = v.numero.trim().toLocaleLowerCase("fr");
  if (locauxTries(m).some((l) => l.id !== sauf && l.numero.toLocaleLowerCase("fr") === cle)) return "numero-pris";
  return null;
}

/** Numéro proposé : le plus grand numéro entier + 1 (« 101 » → « 102 »), sinon « 1 ». Rien n'est supposé d'autre. */
export function numeroSuivant(m: Modele): string {
  const entiers = locauxTries(m).map((l) => (/^\d+$/.test(l.numero) ? Number(l.numero) : null)).filter((n): n is number => n !== null);
  return String(entiers.length ? Math.max(...entiers) + 1 : 1);
}

/** Crée un local sur une face horizontale de la racine (un pas). Une face ne porte qu'un local. */
export function creerLocal(m: Modele, face: Id, v: ValeursLocal): ResultatLocal {
  const f = m.racine.faces[face];
  if (!f || !horizontale(f)) return refus("face");
  if (locauxTries(m).some((l) => l.face === face)) return refus("face-prise");
  const e = valider(m, v);
  if (e) return refus(e);
  const r = modifierAnnotations(m, (a, id) => {
    const k = id("l");
    a.locaux[k] = { id: k, numero: v.numero.trim(), nom: v.nom.trim(), ...(v.usage ? { usage: v.usage.trim() } : {}), face, ...(v.hauteur !== undefined ? { hauteur: v.hauteur } : {}) };
    return k;
  });
  return { ok: true, modele: r.modele, id: r.extra };
}

/** Modifie numéro, nom, usage et hauteur déclarée d'un local (un pas). */
export function modifierLocal(m: Modele, id: Id, v: ValeursLocal): ResultatLocal {
  const l = m.annotations?.locaux?.[id];
  if (!l) return refus("absent");
  const e = valider(m, v, id);
  if (e) return refus(e);
  const modele = modifierAnnotations(m, (a) => {
    a.locaux[id] = { id, ...(l.ifc ? { ifc: l.ifc } : {}), numero: v.numero.trim(), nom: v.nom.trim(), ...(v.usage ? { usage: v.usage.trim() } : {}), face: l.face, ...(v.hauteur !== undefined ? { hauteur: v.hauteur } : {}), ...(l.fauxPlafond !== undefined ? { fauxPlafond: l.fauxPlafond } : {}) };
  }).modele;
  return { ok: true, modele, id };
}

/** Supprime un local (un pas) ; la géométrie n'est pas touchée. */
export function supprimerLocal(m: Modele, id: Id): ResultatLocal {
  if (!m.annotations?.locaux?.[id]) return refus("absent");
  const modele = modifierAnnotations(m, (a) => {
    delete a.locaux[id];
  }).modele;
  return { ok: true, modele, id };
}

/** Local appuyé sur une face donnée, s'il y en a un. */
export const localDeLaFace = (m: Modele, face: Id): Local | null => locauxTries(m).find((l) => l.face === face) ?? null;
