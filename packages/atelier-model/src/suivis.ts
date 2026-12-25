/**
 * Objets que les contrôles d'après commande relisent (hachures, solides et axes associés, cotes sur une référence externe,
 * liaisons, réseaux, structure, bois, verrous, zones), rangés par contrôle dans l'ordre du modèle.
 *
 * Le modèle est immuable : le rangement d'une table d'objets se calcule une fois et se garde avec elle. Un ajout reprend
 * celui de la table d'origine, sans relire tous les objets. Chaque lot repart d'une relecture (`relireSuivis`).
 */
import type { ModeleAtelier, OccurrenceQuelconque } from "./modele.js";
import type { Classe } from "./ontologie.js";

type Objets = ModeleAtelier["objets"];
type De<C extends Classe> = Extract<OccurrenceQuelconque, { classe: C }>;

export interface ObjetsSuivis {
  readonly hachures: readonly De<"esquisse">[];
  readonly solides: readonly De<"solide">[];
  readonly axes: readonly De<"esquisse">[];
  readonly cotes: readonly De<"cotation">[];
  readonly assemblages: readonly De<"assemblage">[];
  readonly liaisons: readonly De<"liaison">[];
  readonly pieces: readonly De<"piece-mecanique">[];
  readonly supports: readonly De<"support-reseau">[];
  readonly structure: readonly OccurrenceQuelconque[];
  readonly bois: readonly De<"assemblage-bois">[];
  readonly verrouilles: readonly OccurrenceQuelconque[];
  readonly zones: readonly De<"zone">[];
}
type Cle = keyof ObjetsSuivis;

const VIDE: ObjetsSuivis = { hachures: [], solides: [], axes: [], cotes: [], assemblages: [], liaisons: [], pieces: [], supports: [], structure: [], bois: [], verrouilles: [], zones: [] };

/** Contrôles qui relisent cet objet après chaque commande. */
function clesDe(o: OccurrenceQuelconque): Cle[] {
  const cles: Cle[] = [];
  switch (o.classe) {
    case "esquisse":
      if (o.params.forme === "hachure" && o.params.sourceId) cles.push("hachures");
      if (o.params.axeDe) cles.push("axes");
      break;
    case "solide": if (o.params.sourceId) cles.push("solides"); break;
    case "cotation": if (o.params.externe) cles.push("cotes"); break;
    case "assemblage": cles.push("assemblages"); break;
    case "liaison": cles.push("liaisons"); break;
    case "piece-mecanique": cles.push("pieces"); break;
    case "support-reseau": cles.push("supports"); break;
    case "soudure": case "assemblage-structurel": case "armature": case "coulage": cles.push("structure"); break;
    case "assemblage-bois": cles.push("bois"); break;
    case "zone": cles.push("zones"); break;
    default: break;
  }
  if (o.verrouille) cles.push("verrouilles");
  return cles;
}

const connus = new WeakMap<Objets, ObjetsSuivis>();

export function objetsSuivis(objets: Objets): ObjetsSuivis {
  const deja = connus.get(objets);
  if (deja) return deja;
  const r: Record<Cle, OccurrenceQuelconque[]> = { hachures: [], solides: [], axes: [], cotes: [], assemblages: [], liaisons: [], pieces: [], supports: [], structure: [], bois: [], verrouilles: [], zones: [] };
  let vide = true;
  for (const o of Object.values(objets)) for (const k of clesDe(o)) { r[k].push(o); vide = false; }
  const suivis = vide ? VIDE : (r as unknown as ObjetsSuivis);
  connus.set(objets, suivis);
  return suivis;
}

/** Relit la table : à appeler au début d'un lot, qui reçoit son modèle de l'extérieur. */
export function relireSuivis(objets: Objets): void {
  connus.delete(objets);
  objetsSuivis(objets);
}

/** Un identifiant entier se range avant les autres dans une table : l'ordre du modèle n'est alors plus celui des ajouts. */
const ENTIER = /^(0|[1-9]\d*)$/;

/** Table qu'un lot a créée et qu'il est seul à lire : ses ajouts s'y écrivent sans recopier les objets déjà posés. */
export interface TableDuLot { objets: Objets | null }

/** Table d'objets avec un objet de plus ; l'objet ne doit pas y être déjà. `table` : voir `TableDuLot`. */
export function avecObjetAjoute(objets: Objets, o: OccurrenceQuelconque, table?: TableDuLot): Objets {
  const deja = o.id in objets ? undefined : connus.get(objets);
  const surPlace = table !== undefined && table.objets === objets;
  const suite: Objets = surPlace ? objets : { ...objets };
  // Un nom spécial de JavaScript reste une clé ordinaire, comme dans `{ ...objets, [id]: o }`.
  if (o.id === "__proto__") Object.defineProperty(suite, o.id, { value: o, enumerable: true, configurable: true, writable: true });
  else suite[o.id] = o;
  if (table) table.objets = suite;
  if (deja && !ENTIER.test(o.id)) {
    const cles = clesDe(o);
    connus.set(suite, cles.length ? { ...deja, ...Object.fromEntries(cles.map((k) => [k, [...deja[k], o]])) } : deja);
  } else if (surPlace) connus.delete(suite);
  return suite;
}
