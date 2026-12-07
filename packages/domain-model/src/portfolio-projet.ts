/** Le client n'envoie qu'une référence sélectionnée et son empreinte déjà lue. */
export type FamillePortfolio = "k4" | "k5";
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
  /** La présentation ne détient aucun droit : chaque accès à l'origine est à nouveau autorisé. */
  chemin: string | null;
  conclusions?: readonly string[];
}
export interface LectureVersionPortfolio {
  version: VersionPortfolio;
  elements: readonly ElementPortfolio[];
  famillesQualifiees: readonly FamillePortfolio[];
  sourceIndisponible: boolean;
}
export interface VuePortfolio {
  etat: "non-evalue" | "disponible";
  peutEnregistrer: boolean;
  versions: readonly VersionPortfolio[];
  tete: number | null;
}
export interface ValidationsPortfolio {
  etat: "non-evalue" | "disponible";
  elements: readonly ElementPortfolio[];
}
export interface PropositionPortfolio {
  demande: string;
  parent: number | null;
  sources: readonly ReferencePortfolio[];
}
