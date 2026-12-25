/**
 * Annuler / rétablir LOCAL de la Planche (cahier-planche §5.7, C6) : historique de modèles immuables, une opération =
 * un pas ; une correction au champ Mesures après coup (`remplaceDernier`) remplace le dernier pas au lieu d'en
 * ajouter un. Depuis le lot 7, ce module reste local et pur : il ne connaît ni commande ni serveur, mais `Planche.tsx`
 * (`poserHistorique`) envoie chaque pas qui change le modèle (opération, annulation, rétablissement) en commande
 * `planche.operation` (différence structurelle + empreinte d'arrivée, validée par le serveur, R9). Les pas conservés
 * ici sont des modèles complets ; les différences ne servent qu'à la persistance.
 */
import { marquerSiteImporte, suivreSiteImporte, type Modele, type QualiteAltitude, type TraceOperation } from "@parcours/sandbox-planche-model";
import { operationEnregistree, type NomOperation } from "./operations-langue";

/** ±0,00 du projet, rangé hors du modèle (index des Planches) : valeur, système vertical et statut. */
export interface EtatZero {
  readonly altitudeRef: number | null;
  readonly altitudeQualite: QualiteAltitude | null;
}

export const memeZero = (a: EtatZero, b: EtatZero): boolean =>
  a.altitudeRef === b.altitudeRef && (a.altitudeQualite?.systemeVertical ?? "") === (b.altitudeQualite?.systemeVertical ?? "") && (a.altitudeQualite?.statut ?? null) === (b.altitudeQualite?.statut ?? null);

export interface Pas {
  readonly modele: Modele;
  /** Opération qui a produit ce modèle (`null` pour l'état de départ). */
  readonly operation: string | null;
  /** Trace de geste éphémère, absente pour les pas qui ne viennent pas d’un outil. */
  readonly operationRejouable?: TraceOperation;
  /** ±0,00 changé par ce pas : `avant` revient à l'annulation, `apres` au rétablissement, avec le modèle du même pas. */
  readonly zero?: { readonly avant: EtatZero; readonly apres: EtatZero };
  /** Pas d'origine, quand une annulation n'a changé que le compteur de numéros : c'est le même pas de l'historique. */
  readonly origine?: Pas;
}

/** Le pas lui-même, ou celui dont il ne diffère que par le compteur de numéros. */
export const pasDOrigine = (p: Pas): Pas => p.origine ?? p;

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
export function enregistrer(h: Historique, modele: Modele, operation: string | NomOperation, remplaceDernier = false, operationRejouable?: TraceOperation): Historique {
  if (modele === h.present.modele) return h;
  // Le nom d'opération s'enregistre en français, quelle que soit la langue de l'écran (`operations-langue.ts`).
  const present: Pas = { modele, operation: operationEnregistree(operation), ...(operationRejouable !== undefined ? { operationRejouable } : {}) };
  if (remplaceDernier && h.passe.length > 0) return { passe: h.passe, present: h.present.zero ? { ...present, zero: h.present.zero } : present, futur: [] };
  const passe = [...h.passe, h.present];
  return { passe: passe.length > PAS_MAX ? passe.slice(passe.length - PAS_MAX) : passe, present, futur: [] };
}

/** Le ±0,00 change, avec ou sans le modèle (point de base) : un seul pas, à annuler et rétablir ensemble. */
export function enregistrerZero(h: Historique, modele: Modele, operation: string | NomOperation, avant: EtatZero, apres: EtatZero): Historique {
  if (memeZero(avant, apres)) return enregistrer(h, modele, operation);
  const passe = [...h.passe, h.present];
  return { passe: passe.length > PAS_MAX ? passe.slice(passe.length - PAS_MAX) : passe, present: { modele, operation: operationEnregistree(operation), zero: { avant, apres } }, futur: [] };
}

/** Le ±0,00 reçu avec l'opération qui vient d'être faite rejoint son pas : Annuler retire les deux. */
export function joindreZero(h: Historique, avant: EtatZero, apres: EtatZero): Historique {
  return memeZero(avant, apres) ? h : { ...h, present: { ...h.present, zero: { avant: h.present.zero?.avant ?? avant, apres } } };
}

export const peutAnnuler = (h: Historique): boolean => h.passe.length > 0;
export const peutRetablir = (h: Historique): boolean => h.futur.length > 0;

/**
 * Le dessin garde la mémoire d'avoir contenu un site : dès qu'un état en contient un, tous ses pas la portent, si bien
 * qu'annuler l'import ne l'efface pas. Un dessin qu'on ouvre ne reçoit rien du précédent.
 */
export function suivreSiteHistorique(avant: Historique, h: Historique): Historique {
  if (h.passe.length === 0 && h.futur.length === 0 && h.present.operation === null) return h;
  const modele = suivreSiteImporte(avant.present.modele, h.present.modele);
  if (modele === h.present.modele) return h;
  const porter = (p: Pas): Pas => { const m = marquerSiteImporte(p.modele); return m === p.modele ? p : { ...p, modele: m }; };
  return { passe: h.passe.map(porter), present: { ...h.present, modele }, futur: h.futur.map(porter) };
}

/** Opération qu'annulerait / rétablirait le prochain pas. */
export const operationAAnnuler = (h: Historique): string | null => (peutAnnuler(h) ? h.present.operation : null);
export const operationARetablir = (h: Historique): string | null => h.futur[0]?.operation ?? null;

/**
 * (G3-007) Un numéro déjà servi ne ressert jamais : l'état rendu garde le compteur atteint. Sans cela, l'objet suivant
 * reprendrait le numéro d'un objet annulé, et coller ce dernier poserait l'autre. Les pas à rétablir le gardent aussi : ils
 * sont ajustés ici, si bien que rétablir rend le pas même qui attendait (`Planche.tsx` le reconnaît à son identité).
 */
const garderCompteur = (rendu: Pas, quitte: Pas): Pas =>
  rendu.modele.prochainId >= quitte.modele.prochainId ? rendu : { ...rendu, modele: { ...rendu.modele, prochainId: quitte.modele.prochainId }, origine: pasDOrigine(rendu) };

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
