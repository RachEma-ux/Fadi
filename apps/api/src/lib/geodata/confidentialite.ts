/**
 * Garde de confidentialité des sites privés (lot SU-3) : tant que l'espace du demandeur a un site privé **actif**, le
 * serveur ne fait aucune lecture distante vers un fournisseur pour cette requête. Le contexte est porté par
 * `AsyncLocalStorage` depuis l'intergiciel de l'API (`routes/geodata/sites.ts`, qui lit l'état en base) jusqu'au seul point
 * de sortie du serveur vers l'origine distante : le client du service `terrain-distant` (`terrain/distant.ts`), qui refuse
 * avant tout appel. Liste des sorties et décision : `SORTIES_RESEAU` et `decisionSortie` du modèle pur.
 *
 * Garanti : aucune requête du serveur vers un fournisseur n'est faite pendant une requête d'un compte dont un site privé
 * est actif — elle ne peut donc pas être paramétrée par la géométrie du site. Seule exception, déclarée (GEO-OSM, sortie
 * `osm-contexte`) : le geste explicite « Lire par emprise anonymisée » transmet au fournisseur Overpass réglé le seul bloc
 * de 3 × 3 mailles fixes (0,03°, environ 3,3 km) qui contient la vue, aligné sur la grille, jamais la position exacte ni
 * le contour du site ; à la vue, rien ne sort. Une maille déjà en cache pour l'espace ne sort pas. Le cache OSM est tenu
 * par espace (décision du 22.12.2026) : une lecture d'un compte n'est ni servie ni signalée à un autre (état « en cache »,
 * date de lecture, emprise du catalogue, compteur du jour, refus de la Planche) ; une maille lue par un autre espace y
 * est une maille jamais lue, et son temps de réponse est celui d'une maille jamais lue (aucun cache commun). Restes
 * déclarés : le quota du fournisseur est commun à tous les espaces (épuisé, il donne à chacun le même motif sur toutes ses
 * mailles, sans lieu ni compte), deux requêtes au plus sont en vol (une attente dit qu'il y a de l'activité, pas où), et
 * le recul de 60 s qui suit un 429 du fournisseur vaut pour tous les espaces (pendant ce recul, chaque compte reçoit le
 * motif « recul » sur les mailles qu'il n'a pas en cache : il apprend qu'une requête a été refusée, ni où ni par qui).
 * Non garanti (déclaré à l'interface) : les tuiles de fond demandées par le navigateur au fournisseur choisi révèlent la
 * zone affichée.
 *
 * Sans base ni réseau ici (testable seul).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { decisionSortie, type SortieReseau } from "@parcours/geodata-model";

interface ContexteConfidentiel { readonly sitePriveActif: boolean }

const contexte = new AsyncLocalStorage<ContexteConfidentiel>();

/** Exécute `f` dans le contexte d'une requête : `sitePriveActif` vrai = sorties gardées refusées. */
export const dansContexteConfidentiel = <T>(sitePriveActif: boolean, f: () => T): T => contexte.run({ sitePriveActif }, f);

/** Motif du refus d'une sortie dans le contexte courant, ou null si elle est permise. */
export function sortieRefusee(sortie: SortieReseau): string | null {
  const d = decisionSortie(sortie, contexte.getStore()?.sitePriveActif === true);
  return d.autorisee ? null : d.motif;
}

/** Site privé actif pour la requête courante (contexte porté par l'intergiciel) ; faux hors contexte. */
export const sitePriveActifCourant = (): boolean => contexte.getStore()?.sitePriveActif === true;
