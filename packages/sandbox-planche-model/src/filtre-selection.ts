/**
 * Filtrer la sélection (famille F05, lot 1, maquette validée par le maître d'ouvrage le 29 novembre 2026, point 37) :
 * la sélection courante est comptée par type, par état, par matière et par balise ; un geste garde ou retire une ligne.
 * Fonctions pures, sans React ni DOM : l'encadré de la Planche, le clic droit et la porte « Modification » du menu par
 * familles disent la même chose.
 */
import { type Contexte, type Face, type Id, type Modele, contexte } from "./geometrie-libre.js";
import { genreAnnotation } from "./annotations.js";
import { type Vec3, add, cross, dot, len, scale, sub } from "./vecteur.js";

/** Types d'éléments, dans l'ordre de l'encadré. */
export const TYPES_FILTRE = ["faces", "aretes", "groupes", "composants", "cotes", "textes", "guides", "plans"] as const;
export type TypeFiltre = (typeof TYPES_FILTRE)[number];
/** États, dans l'ordre de l'encadré. */
export const ETATS_FILTRE = ["masques", "verrouilles", "adoucis", "retournees"] as const;
export type EtatFiltre = (typeof ETATS_FILTRE)[number];

/** Critère d'un geste « Garder » ou « Retirer ». `null` : sans matière (matière par défaut) ou sans balise. */
export type CritereFiltre =
  | { readonly genre: "type"; readonly type: TypeFiltre }
  | { readonly genre: "etat"; readonly etat: EtatFiltre }
  | { readonly genre: "materiau"; readonly materiau: Id | null }
  | { readonly genre: "balise"; readonly balise: Id | null };

/** Une matière ou une balise portée par la sélection, avec le nombre d'éléments qui la portent. */
export interface LigneValeur {
  readonly id: Id | null;
  /** Éléments qui la portent. */
  readonly elements: number;
  /** Parmi eux, faces et objets (groupes ou composants) : l'encadré dit « 12 faces » ou « 4 objets » quand un seul genre. */
  readonly faces: number;
  readonly objets: number;
}

export interface ComptesSelection {
  /** Éléments reconnus de la sélection (les autres identifiants sont ignorés). */
  readonly total: number;
  readonly types: Readonly<Record<TypeFiltre, number>>;
  readonly etats: Readonly<Record<EtatFiltre, number>>;
  /** Matières des faces (recto) et des objets ; `id: null` = matière par défaut. Dans l'ordre d'apparition. */
  readonly materiaux: readonly LigneValeur[];
  /** Balises des faces, arêtes, objets et annotations ; `id: null` = sans balise. Dans l'ordre d'apparition. */
  readonly balises: readonly LigneValeur[];
}

/** Type d'un identifiant de la sélection dans le contexte `c`, sinon `null`. */
function typeDe(m: Modele, c: Contexte, id: Id): TypeFiltre | null {
  if (c.faces[id]) return "faces";
  if (c.aretes[id]) return "aretes";
  const o = c.occurrences[id];
  if (o) return m.definitions[o.definition]?.genre === "composant" ? "composants" : "groupes";
  switch (genreAnnotation(id)) {
    case "cote":
      return m.annotations?.cotes[id] ? "cotes" : null;
    case "texte":
      return m.annotations?.textes[id] ? "textes" : null;
    case "guide":
      return m.annotations?.guides[id] ? "guides" : null;
    case "plan":
      return m.annotations?.plansDeCoupe[id] ? "plans" : null;
    default:
      return null;
  }
}

/** Matière d'un élément : recto d'une face, matière d'un objet ; `undefined` si l'élément n'en porte pas (arête, annotation). */
function materiauDe(c: Contexte, id: Id): Id | null | undefined {
  const f = c.faces[id];
  if (f) return f.materiauRecto ?? null;
  const o = c.occurrences[id];
  if (o) return o.materiau ?? null;
  return undefined;
}

function baliseDe(m: Modele, c: Contexte, id: Id): Id | null {
  const x = c.faces[id] ?? c.aretes[id] ?? c.occurrences[id];
  if (x) return x.balise ?? null;
  const a = m.annotations;
  return a?.cotes[id]?.balise ?? a?.textes[id]?.balise ?? a?.plansDeCoupe[id]?.balise ?? null;
}

const cleArete = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Faces retournées du contexte : dans chaque coque fermée (chaque arête bordée par exactement deux faces), les faces dont
 * l'orientation contredit l'orientation cohérente tournée vers l'extérieur (volume signé positif). Une coque ouverte ne
 * dit rien de son extérieur : ses faces ne sont jamais comptées.
 */
export function facesRetournees(c: Contexte): ReadonlySet<Id> {
  const faces = Object.values(c.faces);
  const sens = (f: Face): Map<string, 1 | -1> => {
    const r = new Map<string, 1 | -1>();
    for (const b of [f.exterieur, ...f.trous]) for (let i = 0; i < b.length; i++) {
      const x = b[i]!, y = b[(i + 1) % b.length]!;
      r.set(cleArete(x, y), x < y ? 1 : -1);
    }
    return r;
  };
  const sensDe = new Map(faces.map((f) => [f.id, sens(f)] as const));
  const parArete = new Map<string, Id[]>();
  for (const [id, s] of sensDe) for (const k of s.keys()) (parArete.get(k) ?? parArete.set(k, []).get(k)!).push(id);
  const pos = (id: Id): Vec3 => c.sommets[id]!.position;
  /** Vecteur aire d'une boucle (somme des produits vectoriels). */
  const aire = (b: readonly Id[]): Vec3 => {
    let s: Vec3 = { x: 0, y: 0, z: 0 };
    if (b.length === 0) return s;
    // Sur un site géoréférencé, les grands produits des coordonnées absolues
    // peuvent faire perdre le signe des petites faces. Une origine propre à la boucle suffit.
    const origine = pos(b[0]!);
    for (let i = 0; i < b.length; i++) s = add(s, cross(sub(pos(b[i]!), origine), sub(pos(b[(i + 1) % b.length]!), origine)));
    return scale(s, 0.5);
  };
  const retournees = new Set<Id>();
  const vus = new Set<Id>();
  for (const depart of faces) {
    if (vus.has(depart.id)) continue;
    // Parcours de la coque : `inverse` = la face doit être retournée pour s'accorder avec la face de départ.
    const inverse = new Map<Id, boolean>([[depart.id, false]]);
    const file: Id[] = [depart.id];
    vus.add(depart.id);
    let fermee = true;
    let coherente = true;
    while (file.length) {
      const id = file.shift()!;
      const sf = sensDe.get(id)!;
      for (const [k, d] of sf) {
        const voisines = parArete.get(k)!;
        if (voisines.length !== 2) fermee = false;
        for (const g of voisines) {
          if (g === id) continue;
          const dg = sensDe.get(g)!.get(k)!;
          // Deux faces bien orientées parcourent l'arête partagée en sens contraires.
          const attendu = inverse.get(id)! !== (d === dg);
          if (!inverse.has(g)) {
            inverse.set(g, attendu);
            vus.add(g);
            file.push(g);
          } else if (inverse.get(g) !== attendu) coherente = false;
        }
      }
    }
    if (!fermee || !coherente) continue;
    // Volume signé de l’enveloppe fermée : une seule origine de référence pour toutes les faces.
    const origine = pos(depart.exterieur[0]!);
    let v = 0;
    for (const [id, inv] of inverse) {
      const f = c.faces[id]!;
      const ext = aire(f.exterieur);
      const n = len(ext);
      if (n === 0) continue;
      const u = scale(ext, 1 / n);
      const net = f.trous.reduce((s, t) => s - len(aire(t)), n);
      v += ((inv ? -1 : 1) * dot(sub(pos(f.exterieur[0]!), origine), scale(u, net))) / 3;
    }
    if (Math.abs(v) < 1e-12) continue;
    // Volume négatif : l'orientation de la face de départ regarde vers l'intérieur.
    for (const [id, inv] of inverse) if (inv === v > 0) retournees.add(id);
  }
  return retournees;
}

function etatsDe(c: Contexte, id: Id, retournees: ReadonlySet<Id>): EtatFiltre[] {
  const r: EtatFiltre[] = [];
  const f = c.faces[id], a = c.aretes[id], o = c.occurrences[id];
  if (f?.masquee || a?.masquee || o?.masquee) r.push("masques");
  if (o?.verrouille) r.push("verrouilles");
  if (a?.adoucie) r.push("adoucis");
  if (f && retournees.has(id)) r.push("retournees");
  return r;
}

/** Les éléments reconnus de la sélection, sans doublon, dans leur ordre. */
function reconnus(m: Modele, c: Contexte, selection: readonly Id[]): Id[] {
  const r: Id[] = [];
  const vus = new Set<Id>();
  for (const id of selection) if (!vus.has(id) && typeDe(m, c, id) !== null) (vus.add(id), r.push(id));
  return r;
}

/** Comptes de l'encadré pour la sélection `selection` du contexte `dans` (absent : racine). */
export function compterPourFiltre(m: Modele, selection: readonly Id[], dans?: Id): ComptesSelection {
  const c = contexte(m, dans);
  const ids = reconnus(m, c, selection);
  const types = Object.fromEntries(TYPES_FILTRE.map((t) => [t, 0])) as Record<TypeFiltre, number>;
  const etats = Object.fromEntries(ETATS_FILTRE.map((t) => [t, 0])) as Record<EtatFiltre, number>;
  const retournees = ids.some((id) => c.faces[id]) ? facesRetournees(c) : new Set<Id>();
  const materiaux = new Map<Id | null, { elements: number; faces: number; objets: number }>();
  const balises = new Map<Id | null, { elements: number; faces: number; objets: number }>();
  const compter = (t: Map<Id | null, { elements: number; faces: number; objets: number }>, k: Id | null, id: Id) => {
    const e = t.get(k) ?? t.set(k, { elements: 0, faces: 0, objets: 0 }).get(k)!;
    e.elements++;
    if (c.faces[id]) e.faces++;
    if (c.occurrences[id]) e.objets++;
  };
  for (const id of ids) {
    types[typeDe(m, c, id)!]++;
    for (const e of etatsDe(c, id, retournees)) etats[e]++;
    const mat = materiauDe(c, id);
    if (mat !== undefined) compter(materiaux, mat, id);
    compter(balises, baliseDe(m, c, id), id);
  }
  const lignes = (t: typeof materiaux): LigneValeur[] => [...t].map(([id, e]) => ({ id, ...e }));
  return { total: ids.length, types, etats, materiaux: lignes(materiaux), balises: lignes(balises) };
}

/** Nombre de types différents dans la sélection : la commande ne s'offre dans la barre d'actions qu'à partir de deux. */
export function typesDeLaSelection(m: Modele, selection: readonly Id[], dans?: Id): number {
  const c = contexte(m, dans);
  return new Set(selection.map((id) => typeDe(m, c, id)).filter((t) => t !== null)).size;
}

/** L'élément `id` répond-il au critère ? */
function repond(m: Modele, c: Contexte, id: Id, k: CritereFiltre, retournees: ReadonlySet<Id>): boolean {
  switch (k.genre) {
    case "type":
      return typeDe(m, c, id) === k.type;
    case "etat":
      return etatsDe(c, id, retournees).includes(k.etat);
    case "materiau":
      return materiauDe(c, id) === k.materiau;
    case "balise":
      return baliseDe(m, c, id) === k.balise;
  }
}

/**
 * Garder (`garder = true`) les éléments qui répondent au critère, ou les retirer : nouvelle sélection, dans l'ordre de
 * l'ancienne. Les identifiants inconnus du contexte sont laissés de côté.
 */
export function filtrerSelection(m: Modele, selection: readonly Id[], k: CritereFiltre, garder: boolean, dans?: Id): Id[] {
  const c = contexte(m, dans);
  const ids = reconnus(m, c, selection);
  const retournees = k.genre === "etat" && k.etat === "retournees" ? facesRetournees(c) : new Set<Id>();
  return ids.filter((id) => repond(m, c, id, k, retournees) === garder);
}
