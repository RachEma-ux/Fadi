/**
 * Options internes au noyau de la Planche, hors de l'index du paquet : rien ici n'est offert aux autres modules.
 *
 * Opérations intermédiaires « sans rapport » : une reconstruction de mur enchaîne des opérations du noyau (groupe,
 * segments, pousser-tirer, perçage des baies, rattachement au niveau, annotations) dont seul le modèle sert ; le rapport
 * des différences de chacune n'est jamais lu. `sansRapport` en dispense le calcul. Son résultat n'a pas le même type
 * qu'un résultat complet (le rapport n'y figure pas), et une lecture forcée du rapport (conversion de type) lève une
 * erreur explicite : jamais un rapport vide pris pour « rien n'a changé ».
 */
import type { Rapport, Resultat } from "./geometrie-libre.js";

let actif = 0;

/** Vrai pendant une opération demandée sans rapport (noyau seulement). */
export const rapportOmis = (): boolean => actif > 0;

export const MESSAGE_RAPPORT_OMIS = "Rapport non calculé : opération intermédiaire demandée sans rapport (option interne du noyau).";

const refuser = (): never => { throw new Error(MESSAGE_RAPPORT_OMIS); };

/** Rapport d'une opération sans rapport : toute lecture lève une erreur explicite. */
export const RAPPORT_OMIS: Rapport = Object.freeze({
  get crees(): readonly string[] { return refuser(); },
  get supprimes(): readonly string[] { return refuser(); },
  get modifies(): readonly string[] { return refuser(); },
});

/** Résultat sans rapport : tout ce que rend l'opération, sauf le rapport. */
export type SansRapport<R extends Resultat> = Omit<R, "rapport">;

/** Exécute une opération du noyau sans calculer son rapport (ni celui des opérations qu'elle appelle). */
export function sansRapport<R extends Resultat>(operation: () => R): SansRapport<R> {
  actif++;
  try {
    return operation();
  } finally {
    actif--;
  }
}
