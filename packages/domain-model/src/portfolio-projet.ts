import type { ContourForme } from "./studio05-forme.js";

export type FamillePortfolio = "k4" | "k5";

/** Le client propose des références relues. Le serveur décide à nouveau si elles sont utilisables. */
export interface ReferencePortfolio {
  famille: FamillePortfolio;
  decision: string;
  sha256: string;
}

export interface VersionPortfolio {
  version: number;
  parent: number | null;
  creeLe: string;
}

export interface ElementPortfolio {
  ref: ReferencePortfolio;
  titre: string;
  revision: string | number;
  /** Adresse native vers une source exacte, seulement lorsqu’elle est autorisée. */
  chemin: string | null;
  conclusions?: readonly string[];
  /**
   * Diagrammes GeoData cités par une publication Studio 05 (GDE-L12c), relus à chaque lecture. Absent sans diagramme :
   * l'élément et son empreinte restent alors ceux d'avant GDE-L12c. La zone n'est servie qu'à l'auteur de l'étude, seul
   * à la voir dans GeoData (E66).
   */
  diagrammes?: readonly DiagrammePortfolio[];
  /**
   * Zone d'étude d'une publication Studio 05 : nom figé et surface arrondie au m², jamais sa position. `contourMontre` (E90) :
   * son contour en mètres depuis son propre centre, si l'auteur la montre et si le lecteur peut exporter.
   */
  zoneEtude?: { readonly nom: string; readonly surfaceM2: number | null; readonly contourMontre?: ContourForme };
  /** Zone d'étude que ce lecteur ne lit pas : ni nom, ni surface, seulement « Zone d'étude non montrée ». */
  zoneNonMontree?: true;
}

/**
 * Diagramme cité tel que le lecteur le voit : identifiants pour l'auteur de la publication (adresse dans GeoData), et
 * pour tout autre lecteur « réservé à l'auteur », sans titre ni identifiant (visa du coordinateur, 22.12.2026).
 */
export type DiagrammePortfolio =
  | { readonly id: string; readonly zoneId: string; readonly revision: number; readonly zoneRevision: number }
  | { readonly reserve: "auteur" };

export type EtatFamillesPortfolio = Readonly<Record<FamillePortfolio, {
  readonly qualifiee: boolean;
  readonly sourceIndisponible: boolean;
}>>;

export interface LectureVersionPortfolio {
  version: VersionPortfolio;
  elements: readonly ElementPortfolio[];
  familles: EtatFamillesPortfolio;
}

export interface VuePortfolio {
  etat: "non-evalue" | "disponible";
  peutEnregistrer: boolean;
  versions: readonly VersionPortfolio[];
  tete: number | null;
  familles: EtatFamillesPortfolio;
}

export interface ValidationsPortfolio {
  etat: "non-evalue" | "disponible";
  elements: readonly ElementPortfolio[];
  familles: EtatFamillesPortfolio;
}

export interface PropositionPortfolio {
  demande: string;
  parent: number | null;
  sources: readonly ReferencePortfolio[];
}
