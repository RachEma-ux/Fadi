/**
 * Vue à l'ouverture d'une Planche : le dessin est cadré à chaque passage d'une Planche à une autre, jamais quand la même
 * Planche est rechargée (brouillon d'essai, retour à l'original, version du serveur), car la vue est celle de la personne.
 */

/** Planche chargée : son identifiant et, pour un brouillon d'essai, celui de son original. */
export type PlancheChargee = { readonly id: string; readonly brouillonDe?: string | null };

/** Un brouillon d'essai et son original sont la même Planche. */
const originalDe = (p: PlancheChargee): string => p.brouillonDe ?? p.id;

/**
 * Vrai si la vue de la personne reste. `precedente` : Planche affichée juste avant (`null` au premier chargement) ;
 * `videAvant` : rien n'y était dessiné, donc aucune vue n'avait été choisie.
 */
export const gardeLaVue = (precedente: PlancheChargee | null, suivante: PlancheChargee, videAvant: boolean): boolean =>
  !videAvant && precedente !== null && (precedente.id === suivante.id || originalDe(precedente) === originalDe(suivante));
