/** (DC-0) Textes des erreurs et des avis des composants dynamiques, partagés par la Planche et le panneau (chargé à la demande). */
import { type ErreurDynamique, estAvisDynamique } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { type CleMessage, t } from "../messages";

/** Une valeur ne se sépare pas de son unité en fin de ligne ; un compte porte ses milliers. */
const valeurDite = (v: string): string => (/^\d{4,}$/.test(v) ? Number(v).toLocaleString(NOMBRES) : v.replace(/(\d) (?=(?:mm|cm|m)\b)/g, "$1\u00a0"));
/** Texte d'un avis ou d'une erreur ; `avant` : le panneau annonce ce que fera la prochaine modification. */
export const phraseDynamique = (e: ErreurDynamique, avant = false): string => t((avant && e.cle === "taille-reprise" ? "planche.dynamique.avis.a-reprendre" : `planche.dynamique.erreur.${e.cle}`) as CleMessage, Object.fromEntries(Object.entries(e.args).map(([k, v]) => [k, valeurDite(v)])));
/** (DC-0) Compte rendu d'un geste : la première erreur, sinon l'avis (taille reprise, objet étiré), sinon `null`. */
export function noteDynamique(erreurs: readonly ErreurDynamique[]): string | null {
  const e = erreurs.find((x) => !estAvisDynamique(x)) ?? erreurs.find((x) => x.cle === "taille-reprise") ?? erreurs[0];
  return e ? phraseDynamique(e) : null;
}
