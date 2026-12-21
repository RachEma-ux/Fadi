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

/** Révision effectivement archivée du raster scalaire, pas d’une série de vent. Chaque champ descriptif est lu en base
 * (version et source qualifiées), jamais fourni par le code : un champ absent bloque la preuve. */
export interface ArchiveVentScalaire {
  readonly versionId: string;
  readonly empreinte: string;
  /** Titre de la source en base. */
  readonly produit: string;
  /** Libellé de la version en base (édition et date de lecture). */
  readonly edition: string;
  /** Période déclarée par la version en base. */
  readonly periode: string;
  /** Précision déclarée par la version en base (résolution d’origine, grille livrée), citée telle quelle. */
  readonly precision: string;
  /** Couverture déclarée par la source en base ; elle n’atteste aucune couverture parcellaire. */
  readonly couverture: string;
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
