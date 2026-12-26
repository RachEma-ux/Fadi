import type { Composition, ModeCadreDiagramme } from "@parcours/geodata-model";
import { appeler, type ZoneRecue } from "../client";
import type { ActualisationRequise, Trace } from "./revisions-diagramme";

/** Réponse de GET /diagrammes/:id/:revision/epoque (PLA-517). */
export type LectureEpoque = { etat: "non_conservee"; revisionZone: number } | {
  etat: "disponible"; id: string; revision: number; nom: string; creeLe: string; carte: Composition; traces: Trace[]; mode: ModeCadreDiagramme;
  /** La révision porte des repères ou une feuille, qui ne sont pas montrés. */
  nonRepris: boolean;
  zone: Pick<ZoneRecue, "id" | "nature" | "nom" | "revision" | "geometrie">;
};
export type Reference = { id: string; revision: number };

export const lireEpoque = (r: Reference) =>
  appeler<LectureEpoque>("/diagrammes/" + encodeURIComponent(r.id) + "/" + r.revision + "/epoque");

/** La zone de l'époque remplace la zone courante dans la lecture du diagramme ; les couches restent relues comme d'habitude. */
export const zonesDe = (epoque: Extract<LectureEpoque, { etat: "disponible" }>) =>
  async () => ({ zones: [epoque.zone as ZoneRecue] });

/** L'époque n'est proposée que si la révision demandée est refusée parce que la zone a changé depuis. */
export const epoqueProposee = (demandee: Reference | undefined, avis: ActualisationRequise | undefined) =>
  avis?.cause === "zone" ? demandee : undefined;
