/**
 * Résultat d'une analyse de GeoData, forme commune à l'écran des analyses et aux fiches du catalogue thématique.
 * Aucun texte d'interface ici : une rubrique est nommée par son identifiant, l'écran porte son libellé. Une rubrique
 * « non évalué » n'a jamais de valeur et dit pourquoi ; une valeur absente n'est jamais zéro. Pur, sans droits : ils sont
 * contrôlés par le serveur, à chaque lecture.
 */
export const FORME_ANALYSE = "geodata.analyse/1" as const;
export const ANALYSES = [
  "statistiques", "climat", "vent", "mobilite", "environnement", "barometre",
  "topographie", "courbes de niveau", "pentes", "population", "densité", "prix immobiliers", "visibilité",
] as const;
export type NomAnalyse = typeof ANALYSES[number];

export interface SourceAnalyse {
  /** Version publiée lue, et son empreinte SHA-256. */
  readonly version: string;
  readonly empreinte: string;
  readonly periode: string | null;
  readonly licence: string;
  readonly attribution: string;
}

/** Ce que la valeur décrit : la zone exacte, un territoire entier (jamais un prorata) ou un point. */
export type PorteeAnalyse =
  | { readonly genre: "zone"; readonly id: string; readonly revision: number }
  | { readonly genre: "territoire"; readonly code: string; readonly nom: string; readonly niveau: string }
  | { readonly genre: "point"; readonly lon: number; readonly lat: number };

interface CommunRubrique {
  readonly id: string;
  readonly unite: string | null;
  readonly manques: readonly string[];
  readonly sources: readonly SourceAnalyse[];
}
export type RubriqueAnalyse = CommunRubrique & (
  | { readonly etat: "évalué"; readonly valeur: number | string; readonly motif: null }
  | { readonly etat: "non évalué"; readonly valeur: null; readonly motif: string }
);

export interface ResultatAnalyse {
  readonly forme: typeof FORME_ANALYSE;
  readonly analyse: NomAnalyse;
  readonly mention: "non réglementaire" | null;
  /** Méthode de calcul et sa version ; `null` quand rien n'a été calculé. */
  readonly methode: { readonly id: string; readonly version: string } | null;
  readonly portee: PorteeAnalyse | null;
  readonly rubriques: readonly RubriqueAnalyse[];
}

export const nonEvalue = (id: string, motif: string, manques: readonly string[] = [], unite: string | null = null): RubriqueAnalyse =>
  ({ id, etat: "non évalué", valeur: null, unite, motif, manques, sources: [] });

/** Une valeur absente ou non finie ne devient jamais « évalué » : la rubrique garde le motif donné. */
export function rubrique(id: string, valeur: number | string | null, unite: string | null, sources: readonly SourceAnalyse[],
  motif: string, manques: readonly string[] = []): RubriqueAnalyse {
  const lue = typeof valeur === "string" ? valeur.trim() !== "" : typeof valeur === "number" && Number.isFinite(valeur);
  return lue ? { id, etat: "évalué", valeur: valeur as number | string, unite, motif: null, manques, sources }
    : nonEvalue(id, motif, manques, unite);
}

const plein = (s: string) => s.trim() !== "";
/** Source assez complète pour prouver une valeur. */
export const sourceComplete = (s: SourceAnalyse) =>
  plein(s.version) && /^[0-9a-f]{64}$/.test(s.empreinte) && plein(s.licence) && plein(s.attribution);

/** Rubriques qui prouvent quelque chose : évaluées, avec méthode, portée et sources complètes. */
export const rubriquesProuvees = (r: ResultatAnalyse): readonly RubriqueAnalyse[] =>
  r.methode === null || !plein(r.methode.id) || !plein(r.methode.version) || r.portee === null ? []
    : r.rubriques.filter((x) => x.etat === "évalué" && x.sources.length > 0 && x.sources.every(sourceComplete));
