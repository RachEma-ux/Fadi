/**
 * Longues listes d'une réponse lue à part (`lecture-a-part.ts`). Les nombres voyagent en blocs de mémoire, puis
 * redeviennent des listes ordinaires par étapes ; les autres listes voyagent en plusieurs messages. Une réponse, même
 * très longue, ne retient donc pas les autres demandes de l'API. Réponse rendue identique.
 */
type Chemin = readonly (string | number)[];
/** Suite d'une réponse : une liste de nombres entière, ou des éléments à ajouter au bout d'une liste. */
export type SuiteReponse = { readonly chemin: Chemin; readonly valeurs: Float64Array } | { readonly chemin: Chemin; readonly elements: readonly unknown[] };
export interface ReponseEmballee { readonly reponse: unknown; readonly suites: readonly SuiteReponse[] }

/** En dessous, une liste de nombres voyage telle quelle : le gain ne vaut pas un bloc. */
export const LISTE_LONGUE = 3_000;
/** Éléments d'un message, tout compris : au-delà, la liste qui les porte continue dans le suivant. */
export const ELEMENTS_MESSAGE = 5_000;
const TRANCHE = 50_000;

const estListeLongue = (v: unknown): v is number[] => {
  if (!Array.isArray(v) || v.length < LISTE_LONGUE) return false;
  // Boucle par rang : une case vide n'est pas un nombre, la liste voyage alors telle quelle.
  for (let i = 0; i < v.length; i++) if (typeof v[i] !== "number") return false;
  return true;
};

/** Sort les longues listes d'une réponse, celle qui en contient une autre avant elle ; l'original n'est pas modifié. */
export function emballer(reponse: unknown): ReponseEmballee {
  const suites: SuiteReponse[] = [];
  /** Éléments copiés depuis le début, listes sorties non comprises. */
  let n = 0;
  const copier = (v: unknown, chemin: Chemin): unknown => {
    if (typeof v !== "object" || v === null) return v;
    if (estListeLongue(v)) {
      suites.push({ chemin, valeurs: Float64Array.from(v) });
      return null;
    }
    if (Array.isArray(v)) {
      const avant = n, lots: unknown[][] = [[]];
      let debut = n;
      for (let i = 0; i < v.length; i++) {
        if (n - debut >= ELEMENTS_MESSAGE) {
          lots.push([]);
          debut = n;
        }
        n++;
        lots.at(-1)!.push(copier(v[i], [...chemin, i]));
      }
      if (lots.length === 1) return lots[0];
      n = avant;
      for (const elements of lots) suites.push({ chemin, elements });
      return [];
    }
    if (Object.getPrototypeOf(v) !== Object.prototype) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copier(x, [...chemin, k])]));
  };
  const copie = copier(reponse, []);
  return { reponse: copie, suites: suites.sort((a, b) => a.chemin.length - b.chemin.length) };
}

/** Remet les listes à leur place, par étapes (`parEtapes`). */
export function* etapesDeballer(e: ReponseEmballee): Generator<void, unknown, void> {
  const racine = { reponse: e.reponse };
  for (const s of e.suites) {
    let parent = racine as unknown as Record<string | number, unknown>, cle: string | number = "reponse";
    for (const c of s.chemin) {
      parent = parent[cle] as Record<string | number, unknown>;
      cle = c;
    }
    if ("elements" in s) {
      const liste = parent[cle] as unknown[];
      for (const x of s.elements) liste.push(x);
      yield;
      continue;
    }
    const liste: number[] = [];
    for (let i = 0; i < s.valeurs.length; i += TRANCHE) {
      for (let j = i, fin = Math.min(s.valeurs.length, i + TRANCHE); j < fin; j++) liste.push(s.valeurs[j]!);
      yield;
    }
    parent[cle] = liste;
  }
  return racine.reponse;
}
