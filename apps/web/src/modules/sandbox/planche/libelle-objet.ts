import type { DesignationObjet } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

/** Nom et type d'un objet, déjà dans la langue de l'interface : à poser dans un élément `translate="no"`. */
export function libelleObjet(d: DesignationObjet | null, secours = 1): string {
  if (!d) return t("planche.objet.autre", { n: String(secours) });
  if (d.nom && d.type === "balise") return d.nom;
  // « Groupe 1 » dit déjà son type : pas de « Groupe 1 (groupe) ».
  if (d.nom && d.nom.toLowerCase().startsWith(d.type)) return d.nom;
  if (d.nom && (d.type === "groupe" || d.type === "composant")) return t(`planche.objet.${d.type}.nomme`, { nom: d.nom });
  return t(`planche.objet.${d.type}`, { n: String(d.rang) });
}
