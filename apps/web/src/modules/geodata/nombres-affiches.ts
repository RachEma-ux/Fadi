/**
 * Nombres de l'écran GeoData dans la langue de la page (X-404). Réservé aux textes que la traduction automatique ne
 * touche pas : `translate="no"`, champs de saisie, image exportée, étiquettes de la carte. Ailleurs, un nombre s'écrit
 * en français (`formatNombre`) et la traduction le convertit ; le convertir deux fois changerait « 1,000 » en « 1.000 ».
 */
import type { LangueNombres } from "@parcours/geodata-model";
import { nombreSaisi } from "./gabarits-contexte-ops";

/** Langue de la page, posée au chargement (changer de langue recharge la page) ; le français sans page. */
export const langueNombres = (): LangueNombres =>
  typeof document !== "undefined" && document.documentElement.lang.startsWith("en") ? "en" : "fr";

/** Groupes de milliers à l'anglaise : « 1,200 », « 12,000.5 » ; « 0,125 » et « 15,2 » n'en sont pas. */
const MILLIERS_ANGLAIS = /^[-+]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/;

/** Nombre saisi dans la langue de la page : en anglais, la virgule des milliers n'est pas une virgule décimale. */
export function nombreSaisiDans(texte: string, langue: LangueNombres): number | null {
  const t = texte.replace(/\s/g, "");
  return nombreSaisi(langue === "en" && MILLIERS_ANGLAIS.test(t) ? t.replaceAll(",", "") : t);
}
