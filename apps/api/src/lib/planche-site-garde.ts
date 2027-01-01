/**
 * Un onglet resté sur une ancienne version de Fadi enregistre un dessin sans dire qu'il a contenu un site : si la version
 * remplacée en contenait un, ou s'en souvenait, et que le nouveau dessin n'en garde rien, le serveur repose cette mémoire.
 * Dans tous les autres cas le dessin reçu est gardé tel quel : l'écran d'aujourd'hui pose la mémoire lui-même.
 */
import { marquerSiteImporte, type Modele } from "@parcours/sandbox-planche-model";
import { CORPS_LEGER } from "./corps-planche.js";
import { lireOctetsDessin } from "./dessin-a-part.js";
import { lireDessinRecu, type DessinEcrit } from "./dessin-lecture.js";

/** Un dessin lourd se relit dans un processus séparé. */
const contientSite = async (texte: string): Promise<boolean> =>
  (texte.length > CORPS_LEGER ? await lireOctetsDessin({ genre: "site" }, Buffer.from(texte)) : lireDessinRecu({ genre: "site" }, JSON.parse(texte))).site;

/** `lireAvant` (texte de la version remplacée) n'est appelé que si le dessin reçu ne dit rien d'un site. */
export async function garderMemoireSite(recu: { readonly dessin: DessinEcrit; readonly site: boolean }, lireAvant: () => Promise<string | null>): Promise<DessinEcrit> {
  if (recu.site) return recu.dessin;
  const avant = await lireAvant();
  if (avant === null || !(await contientSite(avant))) return recu.dessin;
  const texte = JSON.stringify(marquerSiteImporte(JSON.parse(recu.dessin.texte) as Modele));
  return { texte, octets: Buffer.byteLength(texte) };
}
