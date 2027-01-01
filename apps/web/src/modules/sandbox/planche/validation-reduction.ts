/**
 * Validation des valeurs rendues par le travailleur `reduction-maillage.worker.ts` (EX-063, niveau 2) : chaque issue porte
 * les mesures que la Planche affiche. Une valeur incomplète est refusée, avec son motif ; rien n'est complété ni remplacé
 * par zéro. La même garde vaut pour l'exécution directe.
 */
import type { ErreurReduction } from "@parcours/sandbox-planche-model";
import { NATURE_REDUCTION } from "./reduction-traitements";
import { NATURE_VOLUME } from "./volume-traitements";

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const mesure = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const compte = (v: unknown): v is number => mesure(v) && Number.isInteger(v);
const contenu = (v: unknown): boolean => objet(v) && ["sommets", "aretes", "faces", "courbes", "occurrences"].every((k) => objet(v[k]));

const ERREURS: Readonly<Record<ErreurReduction, true>> = {
  absent: true, verrouille: true, imbrique: true, libres: true, vide: true, matieres: true, reglage: true, ecart: true, inchange: true,
};
const COMPTES = ["facesAvant", "facesApres", "trianglesAvant", "trianglesApres", "aretesVives", "aretesVivesGardees", "occurrences", "frontieres"] as const;

function apercu(v: unknown): boolean {
  return objet(v) && COMPTES.every((k) => compte(v[k])) && mesure(v["ecart"]) && typeof v["adoucir"] === "boolean" && contenu(v["contenu"])
    && Array.isArray(v["matieres"]) && v["matieres"].every((x) => typeof x === "string") && (v["materiau"] === undefined || typeof v["materiau"] === "string");
}

function reduction(r: Record<string, unknown>): string | null {
  if (r["ok"] === true) return apercu(r) ? null : "aperçu incomplet";
  if (r["ok"] !== false || typeof r["erreur"] !== "string" || !Object.hasOwn(ERREURS, r["erreur"])) return "issue inconnue";
  // Un écart dépassé s'affiche avec sa valeur : sans elle, l'issue ne dit rien.
  if (r["apercu"] === undefined) return r["erreur"] === "ecart" ? "écart sans mesure" : null;
  return apercu(r["apercu"]) ? null : "aperçu incomplet";
}

function volume(r: Record<string, unknown>): string | null {
  if (r["ok"] === true) return contenu(r["contenu"]) && compte(r["prochainId"]) ? null : "contenu incomplet";
  return r["ok"] === false && typeof r["motif"] === "string" && r["motif"] !== "" ? null : "issue inconnue";
}

/** `null` : valeur admise ; sinon le motif du refus. */
export function validerValeurReduction(nature: string, valeur: unknown): string | null {
  if (!objet(valeur) || !objet(valeur["resultat"])) return "résultat absent";
  if (!mesure(valeur["ms"])) return "durée absente";
  if (nature === NATURE_REDUCTION) return reduction(valeur["resultat"]);
  if (nature === NATURE_VOLUME) return volume(valeur["resultat"]);
  return "nature inconnue";
}
