/**
 * Un onglet resté sur une ancienne version de Fadi enregistre un dessin sans dire qu'il a contenu un site : si la version
 * remplacée en contenait un, ou s'en souvenait, et que le nouveau dessin n'en garde rien, le serveur repose cette mémoire.
 * Dans tous les autres cas le dessin reçu est rendu tel quel : l'écran d'aujourd'hui pose la mémoire lui-même.
 */
import { aContenuSite, marquerSiteImporte, type Modele } from "@parcours/sandbox-planche-model";

/** `lireAvant` n'est appelé que si le dessin reçu ne dit rien d'un site. */
export async function garderMemoireSite(recu: Modele, lireAvant: () => Promise<Modele | null>): Promise<Modele> {
  if (aContenuSite(recu)) return recu;
  const avant = await lireAvant();
  return avant && aContenuSite(avant) ? marquerSiteImporte(recu) : recu;
}
