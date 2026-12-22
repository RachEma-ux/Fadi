/**
 * Vue à l'ouverture d'une Planche : le dessin est cadré à sa première ouverture dans l'onglet, jamais quand le même dessin
 * est rechargé (brouillon d'essai, retour à l'original, version du serveur), car la vue est alors celle de la personne.
 */

/** Planche chargée : son identifiant et, pour un brouillon d'essai, celui de son original. */
export type PlancheChargee = { readonly id: string; readonly brouillonDe?: string | null };

/**
 * - `cadrer` : montrer tout le dessin s'il n'est pas déjà entier à l'écran ;
 * - `si-invisible` : cadrer seulement si rien du dessin n'est à l'écran ;
 * - `garder` : ne pas toucher à la vue.
 */
export type RegleOuverture = "cadrer" | "si-invisible" | "garder";

/** Un brouillon d'essai et son original sont le même dessin. */
const dessinDe = (p: PlancheChargee): string => p.brouillonDe ?? p.id;

/**
 * Règle de la Planche qui s'ouvre. `precedente` : Planche affichée juste avant (`null` au premier chargement) ; `videAvant` :
 * rien n'était dessiné, donc aucune vue n'avait été choisie ; `ouvertes` : dessins déjà ouverts dans l'onglet, complété ici.
 */
export function regleOuverture(precedente: PlancheChargee | null, suivante: PlancheChargee, videAvant: boolean, ouvertes: Set<string>): RegleOuverture {
  const dessin = dessinDe(suivante);
  const dejaOuverte = ouvertes.has(dessin) || ouvertes.has(suivante.id);
  ouvertes.add(dessin).add(suivante.id);
  if (!dejaOuverte) return "cadrer";
  const memeDessin = precedente !== null && (dessinDe(precedente) === dessin || precedente.id === suivante.id);
  if (memeDessin) return videAvant ? "cadrer" : "garder";
  return "si-invisible";
}
