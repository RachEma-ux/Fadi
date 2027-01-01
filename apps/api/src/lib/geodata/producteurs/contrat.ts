/**
 * Porte commune des fiches du catalogue thématique. Un producteur déclare sa famille, la méthode et la version de son calcul,
 * et les droits qu'il exige de ses sources ; il lit la zone demandée et rend un résultat complet ou un motif. La porte
 * (`index.ts`) compare ce qu'il rend à ce qu'il a déclaré : sans preuve, la fiche reste fermée.
 */
import { FORME_ANALYSE, nonEvalue, type DroitsVersion, type NomAnalyse, type ResultatAnalyse, type RubriqueAnalyse } from "@parcours/geodata-model";
import type { StockageOsm } from "../osm-emprise.js";
import type { Executeur } from "../terrain/services.js";
import type { StockageTerrain } from "../terrain/stockage.js";
import type { ZoneAnalyse } from "./zone.js";

export interface Lecture { readonly ex: Executeur; readonly stockage: StockageTerrain | null; readonly zone: ZoneAnalyse;
  /** Résultats des producteurs déjà passés, pour ceux qui les reprennent (synthèse de la zone). */
  readonly deja?: readonly ResultatAnalyse[];
  /** Espace de la personne : ses mailles OpenStreetMap déjà lues, jamais celles d'un autre. */
  readonly osm: Pick<StockageOsm, "lire"> }

export interface Producteur {
  readonly analyse: NomAnalyse;
  /** `null` : aucun calcul qualifié n'existe encore ; le producteur ne rend alors que des motifs. */
  readonly methode: { readonly id: string; readonly version: string } | null;
  /** Droits exigés de chaque source, en plus de la consultation. Une liste vide est refusée. */
  readonly droits: readonly (keyof DroitsVersion)[];
  readonly lire: (lecture: Lecture) => Promise<ResultatAnalyse>;
}

export type Declaration = Pick<Producteur, "analyse" | "droits"> & { readonly methode: NonNullable<Producteur["methode"]> };

/** Fiche fermée : un seul motif, aucune méthode ni portée annoncée. */
export const ferme = (analyse: NomAnalyse, motif: string, manques: readonly string[] = []): ResultatAnalyse =>
  ({ forme: FORME_ANALYSE, analyse, mention: null, methode: null, portee: null, rubriques: [nonEvalue(analyse, motif, manques)] });

/** Résultat mesuré sur le contour exact de la zone. */
export const surLaZone = (p: Pick<Declaration, "analyse" | "methode">, zone: ZoneAnalyse, rubriques: readonly RubriqueAnalyse[]): ResultatAnalyse =>
  ({ forme: FORME_ANALYSE, analyse: p.analyse, mention: null, methode: p.methode, portee: { genre: "zone", id: zone.id, revision: zone.revision }, rubriques });
