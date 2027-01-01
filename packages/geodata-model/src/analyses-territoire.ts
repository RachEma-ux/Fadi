import type { TypeBien } from "./prix/types.js";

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
  "plein/vide", "morphologie",
  "ensoleillement", "ombres", "transports", "isochrones", "occupation du sol",
  "voirie", "hiérarchie routière", "usages des bâtiments", "équipements", "hydrographie", "activités", "contraintes", "accessibilité",
  "opportunités", "synthèse multicritère", "demande immobilière",
] as const;
export type NomAnalyse = typeof ANALYSES[number];

export interface SourceAnalyse {
  /** Nom de la source, numéro de version du producteur (`null` s'il n'en donne pas) et date de publication (ISO). */
  readonly nom: string;
  readonly edition: string | null;
  readonly publieeLe: string;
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
  /** Plusieurs territoires touchés par la zone : chacun garde sa valeur (`lieu` de la rubrique), jamais un total. */
  | { readonly genre: "territoires"; readonly niveau: string; readonly territoires: readonly { readonly code: string; readonly nom: string }[] }
  | { readonly genre: "point"; readonly lon: number; readonly lat: number };

interface CommunRubrique {
  readonly id: string;
  /** Nom du territoire que la valeur décrit, quand le résultat en couvre plusieurs. */
  readonly lieu?: string;
  /** Type de bien décrit par un prix. */
  readonly bien?: TypeBien;
  /** Nombre d'annonces dont la valeur est tirée, et montant abrégé par l'éditeur (« 3,3 M »). */
  readonly annonces?: number;
  readonly approximatif?: boolean;
  /** Ce que la ligne compte quand une même mesure se répète : catégorie écrite par la source, sous-famille du registre. */
  readonly objet?: string;
  readonly unite: string | null;
  readonly manques: readonly string[];
  readonly sources: readonly SourceAnalyse[];
}
export type RubriqueAnalyse = CommunRubrique & (
  | { readonly etat: "évalué"; readonly valeur: number | string; readonly motif: null }
  | { readonly etat: "non évalué"; readonly valeur: null; readonly motif: string }
);

/**
 * Plan mesuré avec les valeurs, nord en haut. Les contours sont des chemins SVG en mètres depuis le coin nord-ouest de la
 * zone, simplifiés pour l'affichage : aucune valeur n'en est tirée. `inconnu` est la part que la source ne dit pas couvrir ;
 * elle n'est jamais dessinée comme un vide.
 */
export interface DessinPleinVide {
  readonly forme: "plan-plein-vide/1";
  readonly largeurM: number;
  readonly hauteurM: number;
  readonly zone: string;
  readonly plein: string;
  readonly inconnu: string;
  readonly couverture: "entière" | "partielle" | "non déclarée";
}

export interface ResultatAnalyse {
  readonly forme: typeof FORME_ANALYSE;
  readonly analyse: NomAnalyse;
  readonly mention: "non réglementaire" | null;
  /** Méthode de calcul et sa version ; `null` quand rien n'a été calculé. */
  readonly methode: { readonly id: string; readonly version: string } | null;
  readonly portee: PorteeAnalyse | null;
  readonly rubriques: readonly RubriqueAnalyse[];
  readonly dessin?: DessinPleinVide;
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
  plein(s.nom) && Number.isFinite(Date.parse(s.publieeLe)) && plein(s.version) && /^[0-9a-f]{64}$/.test(s.empreinte) && plein(s.licence) && plein(s.attribution);

/** Rubriques qui prouvent quelque chose : évaluées, avec méthode, portée et sources complètes. */
export const rubriquesProuvees = (r: ResultatAnalyse): readonly RubriqueAnalyse[] =>
  r.methode === null || !plein(r.methode.id) || !plein(r.methode.version) || r.portee === null ? []
    : r.rubriques.filter((x) => x.etat === "évalué" && x.sources.length > 0 && x.sources.every(sourceComplete));
