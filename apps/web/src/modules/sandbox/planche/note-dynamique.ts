/** (DC-0) Textes des erreurs et des avis des composants dynamiques, partagés par la Planche et le panneau (chargé à la demande). */
import { type ErreurDynamique, estAvisDynamique } from "@parcours/sandbox-planche-model";
import { type CleMessage, t } from "../messages";

/** Texte d'un avis ou d'une erreur ; `avant` : le panneau annonce ce que fera la prochaine modification. */
export const phraseDynamique = (e: ErreurDynamique, avant = false): string => t((avant && e.cle === "taille-reprise" ? "planche.dynamique.avis.a-reprendre" : `planche.dynamique.erreur.${e.cle}`) as CleMessage, e.args);
/** (DC-0) Compte rendu d'un geste : la première erreur, sinon l'avis (taille reprise, objet étiré), sinon `null`. */
export function noteDynamique(erreurs: readonly ErreurDynamique[]): string | null {
  const e = erreurs.find((x) => !estAvisDynamique(x)) ?? erreurs.find((x) => x.cle === "taille-reprise") ?? erreurs[0];
  return e ? phraseDynamique(e) : null;
}
