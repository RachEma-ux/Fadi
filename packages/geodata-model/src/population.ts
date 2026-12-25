/**
 * Jeux de population (PLA-130) : forme commune au serveur et aux écrans. Un jeu est publié avec sa source, ou refusé avec
 * un motif ; une population absente garde le sien. Aucune valeur, aucun lieu ici.
 */
import type { DroitsVersion, Usage } from "./droits.js";
import type { MotifAbsence } from "./valeurs.js";

export const NIVEAUX_POPULATION = {
  royaume: "Royaume", regions: "Région", provinces: "Province ou préfecture", communes: "Commune",
} as const;
export type NiveauPopulation = keyof typeof NIVEAUX_POPULATION;

export const MOTIFS_REFUS_POPULATION = {
  "source-absente": "Source absente de la base",
  "non-publiee": "Aucune version publiée",
  "qualification-provisoire": "Source provisoire, en attente de qualification",
  "donnees-synthetiques": "Données d'essai, sans valeur réelle",
  "usage-non-autorise": "Droit d'usage non qualifié",
  "licence-absente": "Licence ou attribution manquante",
  "controles-refuses": "Contrôles d'import non réussis",
  "fichier-absent": "Fichier d'origine non archivé",
  "qualification-requise": "Aucun produit qualifié : résolution, emprise, archive et droits restent à établir",
  "niveau-manquant": "Un des quatre niveaux du recensement n'est pas publié",
  "lecture-incomplete": "Lecture incomplète des données publiées",
  "donnees-incoherentes": "Données publiées contradictoires",
} as const;
export type MotifRefusPopulation = keyof typeof MOTIFS_REFUS_POPULATION;

export const libelleRefusPopulation = (m: MotifRefusPopulation): string => MOTIFS_REFUS_POPULATION[m];

export interface SourcePopulation {
  /** Identifiant et empreinte de la version : la référence qu'une étude peut reprendre. */
  readonly id: string;
  readonly revision: string;
  readonly titre: string;
  readonly fournisseur: string;
  readonly version: string;
  readonly periode: string | null;
  readonly licence: string;
  readonly attribution: string;
  readonly droits: DroitsVersion;
}

export interface JeuPopulation {
  readonly cle: string;
  readonly nature: "population-legale" | "estimation";
  /** Niveau du recensement ; null pour une grille d'estimation. */
  readonly niveau: NiveauPopulation | null;
  readonly etat: "publie" | "refuse";
  readonly motif: MotifRefusPopulation | null;
  /** Usage qui manque quand le motif est « usage-non-autorise ». */
  readonly usage: Usage | null;
  readonly source: SourcePopulation | null;
  /** Fiche du registre des sources, pour un jeu sans aucune version qualifiée ; null sinon. */
  readonly registre: { readonly id: string; readonly statut: string; readonly niveauPreuve: string } | null;
}

export interface UnitePopulation {
  readonly niveau: NiveauPopulation;
  readonly code: string;
  readonly nom: string;
  /** Unités publiées qui contiennent celle-ci, de la plus proche au Royaume : leurs populations ne s'ajoutent pas. */
  readonly ancetres: readonly { readonly niveau: NiveauPopulation; readonly code: string; readonly nom: string }[];
  readonly population: number | null;
  readonly motifAbsence: MotifAbsence | null;
  readonly periode: string;
  readonly unite: string;
  readonly definition: string;
  /** Version lue : la source est celle du jeu publié de ce niveau. */
  readonly versionId: string;
}

export interface EffectifNiveau { readonly versionId: string; readonly unites: number; readonly absences: number; readonly effectif: number | null }
export type RapprochementPopulation =
  | {
      readonly etat: "publie"; readonly periode: string;
      readonly niveaux: Readonly<Record<NiveauPopulation, EffectifNiveau>>;
      /** Vrai si le Royaume, les régions et les provinces donnent le même effectif ; null si un effectif manque. */
      readonly concordance: boolean | null;
      readonly ecartCommunes: number | null;
      readonly couvertureCommunes: number | null;
    }
  | { readonly etat: "refuse"; readonly motif: MotifRefusPopulation };

export type EstimationPopulation =
  | { readonly etat: "publie"; readonly valeur: number | null; readonly unite: string; readonly pasDegres: readonly number[]; readonly precision: string | null }
  | { readonly etat: "refuse"; readonly motif: MotifRefusPopulation };

export interface JeuxPopulationRecus { readonly jeux: readonly JeuPopulation[]; readonly rapprochement: RapprochementPopulation }
export interface RecherchePopulationRecue { readonly jeux: readonly JeuPopulation[]; readonly unites: readonly UnitePopulation[]; readonly tronque: boolean }
export interface PointPopulationRecu { readonly jeux: readonly JeuPopulation[]; readonly unites: readonly UnitePopulation[]; readonly estimation: EstimationPopulation }

/** Nom affiché d'un jeu : son niveau pour le recensement, son rôle pour une estimation. */
export function nomJeuPopulation(j: Pick<JeuPopulation, "cle" | "niveau">): string {
  if (j.niveau !== null) return NIVEAUX_POPULATION[j.niveau];
  return j.cle === "GL-GHSL" ? "Estimation mondiale GHSL" : "Estimation par cellule WorldPop";
}
