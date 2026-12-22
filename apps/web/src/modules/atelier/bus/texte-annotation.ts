import { LIBELLES_CORDON, texteAnnotation } from "@parcours/atelier-model";
import { LANGUE, nombreEcran, type Langue } from "../../../lib/i18n";

type Cordon = keyof typeof LIBELLES_CORDON;

/** Symboles élémentaires de la norme ISO 2553, sans le mot « weld » que l'écran porte déjà. */
const CORDONS_ANGLAIS: Readonly<Record<Cordon, string>> = {
  "bout-a-bout": "Square butt", angle: "Fillet", v: "Single-V butt", "demi-v": "Single-bevel butt", u: "Single-U butt", j: "Single-J butt",
  bouchon: "Plug", point: "Spot", ligne: "Seam",
};

/**
 * Texte d'une annotation de fabrication à l'écran. En anglais, une soudure s'écrit en entier (« Single-V butt a5 × 60 (both
 * sides) all around ») : ses morceaux se combinent trop librement pour des phrases du dictionnaire. Le texte du modèle, des
 * plans et des exports reste celui de `texteAnnotation`.
 */
export function texteAnnotationEcran(p: Parameters<typeof texteAnnotation>[0], langue: Langue = LANGUE): string {
  const texte = texteAnnotation(p);
  if (langue !== "en" || p.type !== "soudure") return texte;
  const mesures = /^(?: a[\d,]+)?(?: × [\d,]+)?/.exec(texte.slice(LIBELLES_CORDON[p.cordon].length))?.[0] ?? "";
  const cote = p.cote === "oppose" ? " (other side)" : p.cote === "deux-cotes" ? " (both sides)" : "";
  return `${CORDONS_ANGLAIS[p.cordon]}${nombreEcran(mesures, "en")}${cote}${p.peripherique ? " all around" : ""}${p.chantier ? ", field weld" : ""}${p.procede ? ` ${p.procede}` : ""}`;
}
