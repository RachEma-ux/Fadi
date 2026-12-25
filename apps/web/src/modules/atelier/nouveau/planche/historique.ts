/**
 * Annuler / rétablir LOCAL de la Planche (cahier-planche §5.7, C6) : historique de modèles immuables, une opération =
 * un pas ; une correction au champ Mesures après coup (`remplaceDernier`) remplace le dernier pas au lieu d'en
 * ajouter un. Depuis le lot 7, ce module reste local et pur : il ne connaît ni commande ni serveur, mais `Planche.tsx`
 * (`poserHistorique`) envoie chaque pas qui change le modèle (opération, annulation, rétablissement) en commande
 * `planche.operation` (différence structurelle + empreinte d'arrivée, validée par le serveur, R9). Les pas conservés
 * ici sont des modèles complets ; les différences ne servent qu'à la persistance.
 */
import type { Modele } from "@parcours/planche-model";

export interface Pas {
  readonly modele: Modele;
  /** Opération qui a produit ce modèle (`null` pour l'état de départ). */
  readonly operation: string | null;
}

export interface Historique {
  readonly passe: readonly Pas[];
  readonly present: Pas;
  readonly futur: readonly Pas[];
}

/** Nombre de pas conservés (choix Fadi : borne mémoire de l'historique local). */
export const PAS_MAX = 200;

export function historiqueInitial(modele: Modele): Historique {
  return { passe: [], present: { modele, operation: null }, futur: [] };
}

/** Enregistre un nouveau modèle ; `remplaceDernier` remplace le dernier pas (s'il existe) au lieu d'en empiler un. */
export function enregistrer(h: Historique, modele: Modele, operation: string, remplaceDernier = false): Historique {
  if (modele === h.present.modele) return h;
  if (remplaceDernier && h.passe.length > 0) return { passe: h.passe, present: { modele, operation }, futur: [] };
  const passe = [...h.passe, h.present];
  return { passe: passe.length > PAS_MAX ? passe.slice(passe.length - PAS_MAX) : passe, present: { modele, operation }, futur: [] };
}

export const peutAnnuler = (h: Historique): boolean => h.passe.length > 0;
export const peutRetablir = (h: Historique): boolean => h.futur.length > 0;

/** Opération qu'annulerait / rétablirait le prochain pas. */
export const operationAAnnuler = (h: Historique): string | null => (peutAnnuler(h) ? h.present.operation : null);
export const operationARetablir = (h: Historique): string | null => h.futur[0]?.operation ?? null;

/**
 * (X-424) Un numéro déjà servi ne ressert jamais : l'état rendu, et ceux qui restent à rétablir, gardent le compteur atteint.
 * Sans cela l'objet suivant reprendrait le numéro d'un objet annulé, et coller ce dernier poserait l'autre.
 */
const garderCompteur = (rendu: Pas, quitte: Pas): Pas =>
  rendu.modele.prochainId >= quitte.modele.prochainId ? rendu : { ...rendu, modele: { ...rendu.modele, prochainId: quitte.modele.prochainId } };

export function annuler(h: Historique): Historique | null {
  const precedent = h.passe[h.passe.length - 1];
  if (!precedent) return null;
  return { passe: h.passe.slice(0, -1), present: garderCompteur(precedent, h.present), futur: [h.present, ...h.futur.map((p) => garderCompteur(p, h.present))] };
}

export function retablir(h: Historique): Historique | null {
  const suivant = h.futur[0];
  if (!suivant) return null;
  return { passe: [...h.passe, h.present], present: suivant, futur: h.futur.slice(1) };
}
