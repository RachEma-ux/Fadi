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
 * mailles, sans lieu ni compte ; il repart à minuit, heure suisse), deux requêtes au plus sont en vol (une attente dit qu'il y a de l'activité, pas où), et
 * le recul de 60 s qui suit un 429 du fournisseur vaut pour tous les espaces (pendant ce recul, chaque compte reçoit le
 * motif « recul » sur les mailles qu'il n'a pas en cache : il apprend qu'une requête a été refusée, ni où ni par qui).
 * Ces restes sont dits à l'écran, dans la fiche de chaque couche OpenStreetMap (`TEXTE_PARTAGE_OSM`).
 * Non garanti (déclaré à l'interface) : les tuiles de fond demandées par le navigateur au fournisseur choisi révèlent la
 * zone affichée.
 *
 * Un travailleur n'a pas de requête, donc pas ce contexte : ce qu'il lit à l'origine pour un compte relit l'état en base
 * (`sitePriveActifDuCompte`) avant toute sortie, et la demande est déjà refusée dans le contexte de la requête.
 *
 * Aucun accès propre à la base ni au réseau ici (testable seul) : l'exécuteur est fourni.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { decisionSortie, type SortieReseau } from "@parcours/geodata-model";

interface ContexteConfidentiel {
  readonly sitePriveActif: boolean;
  /** Travailleur : contrôle à refaire avant chaque dalle lue à l'origine ; lève l'erreur qui arrête la lecture. */
  readonly avantLecture?: () => Promise<void>;
}

const contexte = new AsyncLocalStorage<ContexteConfidentiel>();

/** Exécute `f` dans le contexte d'une requête : `sitePriveActif` vrai = sorties gardées refusées. */
export const dansContexteConfidentiel = <T>(sitePriveActif: boolean, f: () => T): T => contexte.run({ sitePriveActif }, f);

/** Exécute `f` hors requête (travailleur) : `avantLecture` est rejoué avant chaque dalle lue à l'origine. */
export const avecControleAvantLecture = <T>(avantLecture: () => Promise<void>, f: () => T): T => contexte.run({ sitePriveActif: false, avantLecture }, f);

/** Rejoue le contrôle du travailleur, s'il y en a un ; sans effet pendant une requête. */
export const controlerAvantLecture = async (): Promise<void> => { await contexte.getStore()?.avantLecture?.(); };

/** Motif du refus d'une sortie dans le contexte courant, ou null si elle est permise. */
export function sortieRefusee(sortie: SortieReseau): string | null {
  const d = decisionSortie(sortie, contexte.getStore()?.sitePriveActif === true);
  return d.autorisee ? null : d.motif;
}

/** Site privé actif pour la requête courante (contexte porté par l'intergiciel) ; faux hors contexte. */
export const sitePriveActifCourant = (): boolean => contexte.getStore()?.sitePriveActif === true;

const SQL_SITE_PRIVE_ACTIF = `SELECT 1 FROM geodata_sites s JOIN geodata_espaces e ON e.id = s.espace_id
  WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND s.actif LIMIT 1`;

/** Vrai si l'espace personnel du compte a un site privé actif, lu en base à l'instant (aucun cache). */
export async function sitePriveActifDuCompte(ex: { query(texte: string, valeurs: unknown[]): Promise<{ rows: unknown[] }> }, compteId: string): Promise<boolean> {
  return (await ex.query(SQL_SITE_PRIVE_ACTIF, [compteId])).rows.length > 0;
}
