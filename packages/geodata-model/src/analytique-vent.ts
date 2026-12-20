import type { BlocageEnvironnement } from "./analytique-environnement.js";
import type { DroitsVersion } from "./droits.js";

/** Une fiche documentaire n'est ni une édition acquise, ni un droit sur un autre produit. */
export interface FicheVentVerifiee {
  readonly id: "GL-GWA" | "MA-DGM" | "GL-ERA5";
  readonly empreinteRegistre: string;
  readonly niveauPreuve: string;
  readonly produitDocumente: string;
  readonly territoireDeclare: string;
  readonly couvertureEffective: string;
  readonly droitsDocumentaires: DroitsVersion;
  readonly limites: string;
}

/** Révision effectivement archivée du raster scalaire, pas d’une série de vent. */
export interface ArchiveVentScalaire {
  readonly versionId: string;
  readonly empreinte: string;
  readonly produit: "Global Wind Atlas 4.0 : vitesse moyenne à 100 m (MAR/ESH)";
  readonly periode: "2008–2017";
  readonly resolutionOrigine: "250 m";
  readonly grilleLivree: "0,01°";
  readonly couverture: "Grille nationale masquée ; aucune couverture parcellaire attestée";
  readonly licenceDeclaree: string;
  readonly droitsDeCetteVersion: DroitsVersion;
}

export interface BlocageVent extends BlocageEnvironnement {
  /** Pièces à qualifier, distinctes des sources réellement lues. */
  readonly piecesManquantes: readonly string[];
}

export interface BilanVentG12 {
  readonly roseDesVents: BlocageVent & {
    readonly preuves: { readonly registre: FicheVentVerifiee | null; readonly vitesseMoyenne: ArchiveVentScalaire | null };
  };
  readonly zonesExposees: BlocageVent & {
    readonly sources: readonly {
      readonly id: "MA-DGM" | "GL-ERA5";
      readonly preuve: FicheVentVerifiee | null;
      readonly piecesManquantes: readonly string[];
    }[];
  };
  readonly simulationLbmCfd: BlocageVent & { readonly calculLance: false };
}
