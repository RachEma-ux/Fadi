/**
 * X-228. Lecture pure de la forme commune `geodata.analyse/1` pour l'écran des analyses de la fiche : ligne de résumé,
 * libellé des rubriques, mise en forme des valeurs et des pièces manquantes. Aucune donnée ici : tout vient de l'API.
 */
import { NOMS_METHODES, NOMS_RUBRIQUES, type NomAnalyse, type ResultatAnalyse, type RubriqueAnalyse } from "@parcours/geodata-model";

export const ANALYSES_FICHE = ["statistiques", "climat", "vent", "mobilite", "environnement", "barometre"] as const satisfies readonly NomAnalyse[];
export type AnalyseFiche = (typeof ANALYSES_FICHE)[number];

export const TITRES_ANALYSES: Record<AnalyseFiche, string> = {
  statistiques: "Statistiques territoriales",
  climat: "Climat",
  vent: "Vent",
  mobilite: "Mobilité",
  environnement: "Environnement",
  barometre: "Prix affichés et sources économiques",
};

/** Libellé d'une rubrique et, pour une source économique (`source:<clé>`), la clé à afficher telle quelle. */
export function libelleRubrique(id: string): { libelle: string; cle: string | null } {
  if (id.startsWith("source:")) return { libelle: "Source économique", cle: id.slice("source:".length) };
  return { libelle: NOMS_RUBRIQUES[id] ?? id, cle: null };
}

/** Ligne de résumé d'une section repliée, avec de vrais pluriels. */
export function resumeAnalyse(r: ResultatAnalyse): string {
  const total = r.rubriques.length;
  const evaluees = r.rubriques.filter((x) => x.etat === "évalué").length;
  if (total === 0) return "Aucune rubrique";
  if (evaluees === 0) return total === 1 ? "1 rubrique non évaluée" : `${total} rubriques non évaluées`;
  return `${evaluees} ${evaluees === 1 ? "évaluée" : "évaluées"} sur ${total}`;
}

/** Nombre écrit à la française ; le traducteur de l'interface le convertit en anglais. */
export const nombreFr = (n: number, decimales = 2) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales });

/** Valeur affichée d'une rubrique évaluée. Une grande surface passe en km² ; la valeur exacte en m² va au détail. */
export function valeurAffichee(x: RubriqueAnalyse): { principale: string; exacte: string | null } | null {
  if (x.etat !== "évalué") return null;
  if (typeof x.valeur === "string") return { principale: x.unite ? `${x.valeur} ${x.unite}` : x.valeur, exacte: null };
  if (x.unite === "m²" && Math.abs(x.valeur) >= 1_000_000) {
    return { principale: `${nombreFr(x.valeur / 1_000_000)} km²`, exacte: `${nombreFr(x.valeur, 0)} m²` };
  }
  return { principale: x.unite ? `${nombreFr(x.valeur)} ${x.unite}` : nombreFr(x.valeur), exacte: null };
}

/** Méthode en clair (liste commune) ; null quand rien n'a été calculé. */
export const nomMethode = (r: ResultatAnalyse): string | null =>
  r.methode ? `${NOMS_METHODES[r.methode.id] ?? r.methode.id} (version ${r.methode.version})` : null;

/** Jour de publication (AAAA-MM-JJ, heure suisse), lisible dans les deux langues ; null si la base n'en donne pas. */
export function datePublication(iso: string): string | null {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }) : null;
}
