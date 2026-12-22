/**
 * Longues listes de nombres d'une réponse lue à part (`lecture-a-part.ts`) : elles voyagent en blocs de mémoire, puis
 * redeviennent des listes ordinaires par étapes, sans retenir les autres demandes de l'API. Réponse rendue identique.
 */
export interface ReponseEmballee { readonly reponse: unknown; readonly listes: readonly { readonly chemin: readonly (string | number)[]; readonly valeurs: Float64Array }[] }

/** En dessous, une liste voyage telle quelle : le gain ne vaut pas un bloc. */
export const LISTE_LONGUE = 3_000;
const TRANCHE = 50_000;

const estListeLongue = (v: unknown): v is number[] => {
  if (!Array.isArray(v) || v.length < LISTE_LONGUE) return false;
  // Boucle par rang : une case vide n'est pas un nombre, la liste voyage alors telle quelle.
  for (let i = 0; i < v.length; i++) if (typeof v[i] !== "number") return false;
  return true;
};

/** Sort les longues listes d'une réponse ; l'original n'est pas modifié. */
export function emballer(reponse: unknown): ReponseEmballee {
  const listes: { chemin: (string | number)[]; valeurs: Float64Array }[] = [];
  const copier = (v: unknown, chemin: (string | number)[]): unknown => {
    if (estListeLongue(v)) {
      listes.push({ chemin, valeurs: Float64Array.from(v) });
      return null;
    }
    if (Array.isArray(v)) return v.map((x, i) => (typeof x === "object" && x !== null ? copier(x, [...chemin, i]) : x));
    if (typeof v !== "object" || v === null || Object.getPrototypeOf(v) !== Object.prototype) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "object" && x !== null ? copier(x, [...chemin, k]) : x]));
  };
  return { reponse: copier(reponse, []), listes };
}

/** Remet les listes à leur place, par étapes (`parEtapes`). */
export function* etapesDeballer(e: ReponseEmballee): Generator<void, unknown, void> {
  const racine = { reponse: e.reponse };
  for (const { chemin, valeurs } of e.listes) {
    const liste: number[] = [];
    for (let i = 0; i < valeurs.length; i += TRANCHE) {
      for (let j = i, fin = Math.min(valeurs.length, i + TRANCHE); j < fin; j++) liste.push(valeurs[j]!);
      yield;
    }
    let parent = racine as unknown as Record<string | number, unknown>, cle: string | number = "reponse";
    for (const c of chemin) {
      parent = parent[cle] as Record<string | number, unknown>;
      cle = c;
    }
    parent[cle] = liste;
  }
  return racine.reponse;
}
