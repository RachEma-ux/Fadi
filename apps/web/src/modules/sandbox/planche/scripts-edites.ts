/**
 * Script affiché dans le panneau « Scripts » et issue de sa dernière exécution : à part du panneau, pour que la Planche
 * les tienne sans charger le panneau lui-même, chargé à la demande (proposition du 25 novembre 2026, règle 3).
 */
import { EXEMPLES_SCRIPTS, type ErreurExecutionScript } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";

/** Script affiché dans l'éditeur : un de « Mes scripts », un exemple fourni, ou un nouveau texte. */
export interface ScriptEdite {
  readonly source: "personnel" | "exemple" | "nouveau";
  /** Identifiant du script personnel ou de l'exemple ; `null` pour un nouveau. */
  readonly id: string | null;
  readonly nom: string;
  readonly code: string;
}
export const SCRIPT_NOUVEAU: ScriptEdite = { source: "nouveau", id: null, nom: "", code: "" };
export const scriptExemple = (id: string): ScriptEdite | null => {
  const e = EXEMPLES_SCRIPTS.find((x) => x.id === id);
  return e ? { source: "exemple", id: e.id, nom: t(`planche.scripts.exemple.${e.id}` as CleMessage), code: e.code } : null;
};

/** Issue de la dernière exécution, montrée sous l'éditeur. */
export interface IssueAffichee {
  readonly etat: "encours" | "modifie" | "inchange" | "erreur" | "delai" | "arrete" | "panne" | "perime" | "lecture";
  readonly journal: readonly string[];
  readonly erreur: ErreurExecutionScript | null;
}

