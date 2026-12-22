// GDE-L12d : diagramme publié ouvert depuis son adresse directe (Studio 05, Portfolio). L'adresse ne porte que des
// identifiants ; la zone et la révision sont relues avec les droits du lecteur (une zone d'un autre espace n'est pas
// listée), le diagramme l'est par sa route à l'ouverture. Logique pure.
import type { DiagrammeAdresse } from "@parcours/geodata-model";
import type { ZoneRecue } from "../client";

export interface DiagrammeOuvert extends DiagrammeAdresse { readonly zoneId: string }

export type SituationDiagrammeAdresse =
  | { readonly etat: "lecture" }
  | { readonly etat: "ouvrir"; readonly zone: ZoneRecue }
  | { readonly etat: "indisponible"; readonly motif: "acces" | "zone" };

export const MESSAGES_DIAGRAMME_ADRESSE = {
  lecture: "Ouverture du diagramme publié…",
  acces: "Diagramme indisponible : il n’existe plus, ou vos droits ne permettent pas de le lire.",
  zone: "Diagramme indisponible : la zone a changé depuis sa publication.",
  retourEtude: "Retour à l’étude",
  retourPortfolio: "Retour au Portfolio",
} as const;

/** Page d'origine quand l'historique du navigateur ne permet pas d'y revenir. */
export const RETOUR_PAR_DEFAUT = { etude: "/studio/analyse-sites?onglet=presenter", portfolio: "/" } as const;

export function situerDiagrammeAdresse(d: DiagrammeOuvert, zones: readonly ZoneRecue[], lues: boolean): SituationDiagrammeAdresse {
  if (!lues) return { etat: "lecture" };
  const zone = zones.find((z) => z.id === d.zoneId && z.nature === "zone");
  if (!zone) return { etat: "indisponible", motif: "acces" };
  if (zone.revision !== d.zoneRevision) return { etat: "indisponible", motif: "zone" };
  return { etat: "ouvrir", zone };
}
