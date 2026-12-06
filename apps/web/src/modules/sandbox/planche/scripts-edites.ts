/**
 * Script affiché dans le panneau « Scripts » et issue de sa dernière exécution : à part du panneau, pour que la Planche
 * les tienne sans charger le panneau lui-même, chargé à la demande (proposition du 25 novembre 2026, règle 3).
 */
import { EXEMPLES_SCRIPTS, MAX_CODE_SCRIPT, MAX_CODE_TOTAL, MAX_NOM_SCRIPT, MAX_SCRIPTS, idScript, normaliserCodeScript, validerScripts, type ScriptPersonnel, type ErreurExecutionScript } from "@parcours/sandbox-planche-model";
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


export type RefusEnregistrement = "nom" | "double" | "nombre" | "long" | "total" | "forme";

/** « Mes scripts » après l'enregistrement de `s`, ou le motif du refus. Pur. */
export function enregistrerScript(scripts: readonly ScriptPersonnel[], s: ScriptEdite): { readonly scripts: readonly ScriptPersonnel[]; readonly id: string } | { readonly refus: RefusEnregistrement } {
  const nom = s.nom.trim();
  const code = normaliserCodeScript(s.code);
  if (nom.length === 0 || nom.length > MAX_NOM_SCRIPT) return { refus: "nom" };
  const existant = s.source === "personnel" ? scripts.find((x) => x.id === s.id) : undefined;
  if (scripts.some((x) => x !== existant && x.nom.toLocaleLowerCase("fr") === nom.toLocaleLowerCase("fr"))) return { refus: "double" };
  if (!existant && scripts.length >= MAX_SCRIPTS) return { refus: "nombre" };
  if (code.length > MAX_CODE_SCRIPT) return { refus: "long" };
  const id = existant?.id ?? idScript(nom, scripts.map((x) => x.id));
  const suite = existant ? scripts.map((x) => (x === existant ? { ...existant, id, nom, code } : x)) : [...scripts, { id, nom, code }];
  if (suite.reduce((n, x) => n + x.code.length, 0) > MAX_CODE_TOTAL) return { refus: "total" };
  const v = validerScripts(suite);
  return v.ok ? { scripts: v.scripts, id } : { refus: "forme" };
}

/** Un nom est proposé sans écraser un script du compte, puis peut être renommé comme tout script personnel. */
export function nomPriseScript(scripts: readonly ScriptPersonnel[], base: string): string {
  if (!scripts.some(s => s.nom.toLocaleLowerCase("fr") === base.toLocaleLowerCase("fr"))) return base;
  let n = 2;
  while (scripts.some(s => s.nom.toLocaleLowerCase("fr") === `${base} ${n}`.toLocaleLowerCase("fr"))) n++;
  return `${base} ${n}`;
}
