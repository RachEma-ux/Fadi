/** Message d'un calcul hors du fil principal qui n'aboutit pas, dans la langue de l'interface (Planche). */
import { ErreurHote } from "../../../lib/calcul/hote-worker";
import { t } from "../messages";

export function messageCalcul(e: unknown): string {
  if (!(e instanceof ErreurHote)) return e instanceof Error ? e.message : String(e);
  switch (e.code) {
    case "delai": return t("planche.calcul.delai");
    case "interrompu": return t("planche.calcul.interrompu");
    case "illisible": return t("planche.calcul.illisible");
    case "invalide": return t("planche.calcul.invalide");
    case "indisponible": return t("planche.calcul.indisponible");
    default: return e.message;
  }
}
