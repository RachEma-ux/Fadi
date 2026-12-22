/**
 * Noms d'opération de l'historique (annuler, rétablir, journal de session) : toujours enregistrés en français, langue
 * source (D-163), quelle que soit la langue de l'écran ; traduits à l'affichage seulement. Un historique partagé reste
 * lisible dans les deux langues.
 *
 * - `operationEnregistree` : un nom produit par le catalogue dans la langue de l'écran (« Move », « Scene “A” recalled »)
 *   redevient son texte français (« Déplacer », « Scène « A » rappelée ») ; les valeurs des paramètres sont gardées
 *   telles quelles (nom saisi entre guillemets, nombre déjà au format `NOMBRES`), sauf un libellé du catalogue hors
 *   guillemets, ramené lui aussi. Un texte français partagé par deux clés prend l'anglais de la première.
 * - `afficherOperation` : un nom français du catalogue (modèle compris, paramètres compris) s'affiche dans la langue de
 *   l'écran ; sinon, le dictionnaire de l'interface (`traduireAffichage`). Un nom déjà enregistré en anglais dans un
 *   historique existant n'est pas réécrit : il s'affiche tel quel.
 * - `nomOperation` : un nom pris par sa clé du catalogue s'enregistre directement en français, sans repasser par l'anglais
 *   affiché ; deux clés partagent parfois le même anglais (« Cut » est « Coupe » et « Coupé »), le texte anglais seul ne
 *   dit pas laquelle. Toute opération nommée par le catalogue passe par lui.
 */
import { traduireAffichage } from "../../../lib/i18n";
import { CATALOGUE, LANGUE_INTERFACE, t, type CleMessage, type Langue } from "../messages";

type Gabarit = { re: RegExp; noms: string[]; cites: Set<string>; cle: CleMessage; litteral: number };
type Index = { exact: Map<string, CleMessage>; gabarits: Gabarit[] };

const index = new Map<Langue, Index>();
const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function indexDe(langue: Langue): Index {
  const deja = index.get(langue);
  if (deja) return deja;
  const exact = new Map<string, CleMessage>();
  const gabarits: Gabarit[] = [];
  for (const [cle, texte] of Object.entries(CATALOGUE[langue]) as [CleMessage, string][]) {
    if (!/\{\w+\}/.test(texte)) {
      if (!exact.has(texte)) exact.set(texte, cle);
      continue;
    }
    // Un gabarit sans partie littérale assez longue (« {nom} », « {a} · {b} ») capturerait n'importe quel texte.
    const litteral = texte.replace(/\{\w+\|([^|{}]*)\|[^|{}]*\}/g, "$1").replace(/\{\w+\}/g, "");
    if (!/[A-Za-zÀ-ÿ]{3}/.test(litteral)) continue;
    const noms: string[] = [];
    const src = texte.split(/(\{\w+(?:\|[^|{}]*\|[^|{}]*)?\})/).map((morceau) => {
      const accorde = /^\{\w+\|([^|{}]*)\|([^|{}]*)\}$/.exec(morceau);
      if (accorde) return `(?:${echapper(accorde[1]!)}|${echapper(accorde[2]!)})`;
      const p = /^\{(\w+)\}$/.exec(morceau);
      if (!p) return echapper(morceau);
      const deja = noms.indexOf(p[1]!);
      if (deja >= 0) return `\\${deja + 1}`;
      noms.push(p[1]!);
      return "([\\s\\S]+?)";
    }).join("");
    // Une valeur entre guillemets est un nom saisi : jamais ramenée au catalogue (une scène « Façade » reste « Façade »).
    const cites = new Set([...texte.matchAll(/(?:«[\s\u00a0\u202f]*|“|"|‘)\{(\w+)\}(?:[\s\u00a0\u202f]*»|”|"|’)/g)].map((c) => c[1]!));
    gabarits.push({ re: new RegExp(`^${src}$`), noms, cites, cle, litteral: litteral.length });
  }
  // Le plus précis d'abord : « Scène « {nom} » rappelée » avant « {nom} rappelée ».
  gabarits.sort((a, b) => b.litteral - a.litteral);
  const ix = { exact, gabarits };
  index.set(langue, ix);
  return ix;
}

/** Texte du catalogue écrit en `de`, rendu en `vers` (paramètres compris) ; `null` si le texte n'est pas du catalogue. */
export function convertirCatalogue(texte: string, de: Langue, vers: Langue): string | null {
  if (!texte) return null;
  const ix = indexDe(de);
  const cle = ix.exact.get(texte);
  if (cle) return CATALOGUE[vers][cle];
  for (const g of ix.gabarits) {
    const m = g.re.exec(texte);
    if (!m) continue;
    const params: Record<string, string> = {};
    g.noms.forEach((nom, i) => {
      const v = m[i + 1]!;
      const k = g.cites.has(nom) ? undefined : ix.exact.get(v);
      params[nom] = k ? CATALOGUE[vers][k] : v;
    });
    return t(g.cle, params, vers);
  }
  return null;
}

/** Nom d'opération connu par sa clé, déjà en français. */
export class NomOperation {
  constructor(readonly francais: string) {}
  toString(): string {
    return this.francais;
  }
}
/** Nom d'opération du catalogue, enregistré par sa clé (le texte français, quelle que soit la langue de l'écran). */
export const nomOperation = (cle: CleMessage, params: Record<string, string> = {}): NomOperation => new NomOperation(t(cle, params, "fr"));

const enregistrees = new Map<string, string>();
/** Nom d'opération à enregistrer : toujours en français. */
export function operationEnregistree(nom: string | NomOperation, langue: Langue = LANGUE_INTERFACE): string {
  if (nom instanceof NomOperation) return nom.francais;
  if (langue === "fr" || !nom) return nom;
  let fr = enregistrees.get(nom);
  if (fr === undefined) enregistrees.set(nom, (fr = convertirCatalogue(nom, langue, "fr") ?? nom));
  return fr;
}

const affichees = new Map<string, string | null>();
/** Nom d'opération enregistré (français), affiché dans la langue de l'écran. */
export function afficherOperation(nom: string, langue: Langue = LANGUE_INTERFACE): string {
  if (langue === "fr" || !nom) return nom;
  let en = affichees.get(nom);
  if (en === undefined) affichees.set(nom, (en = convertirCatalogue(nom, "fr", langue)));
  return en ?? traduireAffichage(nom, langue, true);
}
