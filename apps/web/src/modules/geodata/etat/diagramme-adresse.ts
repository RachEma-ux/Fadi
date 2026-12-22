// GDE-L12d : diagramme publié ouvert depuis son adresse directe (Studio 05, Portfolio). L'adresse ne porte que des
// identifiants ; la zone et la révision sont relues avec les droits du lecteur (une zone d'un autre espace n'est pas
// listée), puis le diagramme par sa route, avant tout dialogue (r1). Logique pure, et le crochet de relecture.
import { useEffect, useState } from "react";
import { retourParHistorique, type DiagrammeAdresse } from "@parcours/geodata-model";
import { appeler, ErreurGeoData, type ZoneRecue } from "../client";

export interface DiagrammeOuvert extends DiagrammeAdresse { readonly zoneId: string }

export type SituationDiagrammeAdresse =
  | { readonly etat: "lecture" }
  /** r1 : zone lisible à sa révision ; le diagramme reste à relire avant tout dialogue. */
  | { readonly etat: "verifier"; readonly zone: ZoneRecue }
  | { readonly etat: "ouvrir"; readonly zone: ZoneRecue }
  | { readonly etat: "indisponible"; readonly motif: "acces" | "zone" | "echec" };

/** r1 : relecture du diagramme avant tout dialogue ; `refus` couvre l'absence et le manque de droits (non distingués). */
export type LectureDiagrammeAdresse = "ok" | "refus" | "echec";

export const MESSAGES_DIAGRAMME_ADRESSE = {
  lecture: "Ouverture du diagramme publié…",
  acces: "Diagramme indisponible : il n’existe plus, ou vos droits ne permettent pas de le lire.",
  zone: "Diagramme indisponible : la zone a changé depuis sa publication.",
  echec: "Diagramme non ouvert : la lecture a échoué. Réessayez plus tard.",
  retourEtude: "Retour à l’étude",
  retourPortfolio: "Retour au Portfolio",
} as const;

/** Page d'origine quand l'historique du navigateur ne permet pas d'y revenir. */
export const RETOUR_PAR_DEFAUT = { etude: "/studio/analyse-sites?onglet=presenter", portfolio: "/" } as const;

export function situerDiagrammeAdresse(d: DiagrammeOuvert, zones: readonly ZoneRecue[], lues: boolean,
  lecture?: LectureDiagrammeAdresse): SituationDiagrammeAdresse {
  if (!lues) return { etat: "lecture" };
  const zone = zones.find((z) => z.id === d.zoneId && z.nature === "zone");
  if (!zone) return { etat: "indisponible", motif: "acces" };
  if (zone.revision !== d.zoneRevision) return { etat: "indisponible", motif: "zone" };
  // r1 : un diagramme absent dit le même texte qu'un manque de droits (on ne révèle pas lequel), sans dialogue.
  if (lecture === "refus") return { etat: "indisponible", motif: "acces" };
  if (lecture === "echec") return { etat: "indisponible", motif: "echec" };
  return lecture === "ok" ? { etat: "ouvrir", zone } : { etat: "verifier", zone };
}

/** Statuts de refus de la route d'un diagramme : absent, archivé ou hors des droits du lecteur. */
const REFUS = new Set([401, 403, 404, 410]);

/**
 * r1 : situation du diagramme de l'adresse, avec sa relecture par sa route (droits du lecteur) une fois la zone
 * vérifiée ; le dialogue ne s'ouvre qu'après une relecture réussie.
 */
export function useSituationDiagrammeAdresse(d: DiagrammeOuvert | null, zones: readonly ZoneRecue[], lues: boolean,
  lire: (chemin: string) => Promise<unknown> = (c) => appeler(c)): SituationDiagrammeAdresse | null {
  const cle = d ? `${d.id}~${d.revision}` : null;
  const [lu, recevoir] = useState<{ cle: string; lecture: LectureDiagrammeAdresse }>();
  const lecture = lu && lu.cle === cle ? lu.lecture : undefined;
  const base = d ? situerDiagrammeAdresse(d, zones, lues, lecture) : null;
  const aVerifier = base?.etat === "verifier";
  useEffect(() => {
    if (!d || !cle || !aVerifier) return;
    let actif = true;
    lire(`/diagrammes/${encodeURIComponent(d.id)}/${d.revision}`).then(
      () => { if (actif) recevoir({ cle, lecture: "ok" }); },
      (e: unknown) => { if (actif) recevoir({ cle, lecture: e instanceof ErreurGeoData && REFUS.has(e.statut) ? "refus" : "echec" }); });
    return () => { actif = false; };
  }, [cle, aVerifier]); // eslint-disable-line react-hooks/exhaustive-deps
  return base;
}

/**
 * r1 : retour à la page d'origine. Par l'historique seulement si Fadi a posé l'état à la navigation (lien de l'étude ou
 * du Portfolio) ; un onglet neuf (about:blank avant la page), une arrivée depuis un autre site ou un lien collé vont à
 * l'adresse par défaut.
 */
export function revenirDiagrammeAdresse(retour: DiagrammeOuvert["retour"], fenetre: Pick<Window, "history" | "location"> = window): void {
  if (!retour) return;
  if (retourParHistorique(fenetre.history.state, retour)) fenetre.history.back();
  else fenetre.location.assign(RETOUR_PAR_DEFAUT[retour]);
}
