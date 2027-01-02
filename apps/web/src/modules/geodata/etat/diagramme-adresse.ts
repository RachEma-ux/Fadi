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
  | { readonly etat: "indisponible"; readonly motif: MotifDiagrammeAdresse };

/** Motifs d'un diagramme non ouvert : refus et panne, et (relecture E-27, P2-1) les refus définitifs de la route. */
export type MotifDiagrammeAdresse = "acces" | "zone" | "zones" | "liste" | "echec" | "edition" | "composition" | "preuve" | "feuille" | "inconnu";

/**
 * r1 : relecture du diagramme avant tout dialogue ; `refus` couvre l'absence et le manque de droits (non distingués) ;
 * un 409 « actualisation requise » ou un 422 disent leur motif, jamais « réessayez plus tard ».
 */
export type LectureDiagrammeAdresse = "ok" | "refus" | "echec" | { readonly motif: Exclude<MotifDiagrammeAdresse, "acces" | "liste" | "echec"> };

export const MESSAGES_DIAGRAMME_ADRESSE = {
  lecture: "Ouverture du diagramme publié…",
  acces: "Diagramme indisponible : il n’existe plus, ou vos droits ne permettent pas de le lire.",
  // G7-023 : au-delà de la liste lue, l'absence de la zone ne prouve pas un manque de droits.
  liste: "Diagramme non ouvert : sa zone n’est pas dans la liste lue, limitée aux zones les plus récentes.",
  zone: "Diagramme indisponible : la zone a changé depuis sa publication.",
  zones: "Diagramme non ouvert : la liste des zones n’a pas pu être lue.",
  reessayer: "Réessayer",
  echec: "Diagramme non ouvert : la lecture a échoué. Réessayez plus tard.",
  edition: "Diagramme non ouvert : une nouvelle édition d’une source est parue depuis sa publication.",
  composition: "Diagramme non ouvert : la composition a changé depuis sa publication.",
  preuve: "Diagramme non ouvert : la preuve de calcul est altérée ou incohérente.",
  feuille: "Diagramme non ouvert : sa feuille ne peut plus être relue.",
  // Relecture E-27 de 702bee2c (P3) : un refus dont la cause n'est pas connue de cet écran ne reçoit pas une cause fausse.
  inconnu: "Diagramme indisponible.",
  retourEtude: "Retour à l’étude",
  retourPortfolio: "Retour au Portfolio",
} as const;

/** Page d'origine quand l'historique du navigateur ne permet pas d'y revenir. */
export const RETOUR_PAR_DEFAUT = { etude: "/studio/analyse-sites?onglet=presenter", portfolio: "/" } as const;

export function situerDiagrammeAdresse(d: DiagrammeOuvert, zones: readonly ZoneRecue[], lues: boolean,
  lecture?: LectureDiagrammeAdresse, limitee = false, echecZones = false): SituationDiagrammeAdresse {
  // R1-060 : la liste des zones n'a pas pu être lue : l'échec est dit, jamais une attente sans fin.
  if (!lues) return echecZones ? { etat: "indisponible", motif: "zones" } : { etat: "lecture" };
  const zone = zones.find((z) => z.id === d.zoneId && z.nature === "zone");
  if (!zone) return { etat: "indisponible", motif: limitee ? "liste" : "acces" };
  if (zone.revision !== d.zoneRevision) return { etat: "indisponible", motif: "zone" };
  // r1 : un diagramme absent dit le même texte qu'un manque de droits (on ne révèle pas lequel), sans dialogue.
  if (lecture === "refus") return { etat: "indisponible", motif: "acces" };
  if (lecture === "echec") return { etat: "indisponible", motif: "echec" };
  if (typeof lecture === "object") return { etat: "indisponible", motif: lecture.motif };
  return lecture === "ok" ? { etat: "ouvrir", zone } : { etat: "verifier", zone };
}

/** R1-064 : clé d'une adresse de diagramme (identifiant et révision). */
export const cleDiagrammeAdresse = (d: Pick<DiagrammeOuvert, "id" | "revision">): string => `${d.id}~${d.revision}`;

/**
 * R1-064 : révision de l'adresse à ouvrir pour la zone `zoneId`, tant que la page ne l'a pas notée consommée (dialogue
 * fermé). La consommation vit dans la page : un panneau démonté puis remonté (changement de volet) ne rouvre rien.
 */
export function revisionAdresseAOuvrir(d: DiagrammeOuvert | null, s: SituationDiagrammeAdresse | null, zoneId: string,
  consommee: string | null): { id: string; revision: number } | undefined {
  if (!d || s?.etat !== "ouvrir" || d.zoneId !== zoneId || consommee === cleDiagrammeAdresse(d)) return undefined;
  return { id: d.id, revision: d.revision };
}

/** Statuts de refus de la route d'un diagramme : absent, archivé ou hors des droits du lecteur. */
const REFUS = new Set([401, 403, 404, 410]);

/** Lecture tirée de l'erreur de la route : refus, refus définitif motivé (409, 422) ou panne (réseau, 5xx). */
export function lectureDepuisErreur(e: unknown): LectureDiagrammeAdresse {
  if (!(e instanceof ErreurGeoData)) return "echec";
  if (REFUS.has(e.statut)) return "refus";
  if (e.statut === 409 && e.code === "actualisation_requise") {
    const cause = e.corps["cause"];
    return { motif: cause === "zone" ? "zone" : cause === "composition" ? "composition" : cause === "couche" ? "edition" : "inconnu" };
  }
  if (e.statut === 422) {
    return { motif: e.code === "feuille_indisponible" ? "feuille" : e.code === "resultat_indisponible" ? "preuve" : "inconnu" };
  }
  if (e.statut === 409) return { motif: "inconnu" };
  return "echec";
}

/**
 * r1 : situation du diagramme de l'adresse, avec sa relecture par sa route (droits du lecteur) une fois la zone
 * vérifiée ; le dialogue ne s'ouvre qu'après une relecture réussie.
 */
export function useSituationDiagrammeAdresse(d: DiagrammeOuvert | null, zones: readonly ZoneRecue[], lues: boolean, limitee = false, echecZones = false,
  lire: (chemin: string) => Promise<unknown> = (c) => appeler(c)): SituationDiagrammeAdresse | null {
  const cle = d ? `${d.id}~${d.revision}` : null;
  const [lu, recevoir] = useState<{ cle: string; lecture: LectureDiagrammeAdresse }>();
  const lecture = lu && lu.cle === cle ? lu.lecture : undefined;
  const base = d ? situerDiagrammeAdresse(d, zones, lues, lecture, limitee, echecZones) : null;
  const aVerifier = base?.etat === "verifier";
  useEffect(() => {
    if (!d || !cle || !aVerifier) return;
    let actif = true;
    lire(`/diagrammes/${encodeURIComponent(d.id)}/${d.revision}`).then(
      () => { if (actif) recevoir({ cle, lecture: "ok" }); },
      (e: unknown) => { if (actif) recevoir({ cle, lecture: lectureDepuisErreur(e) }); });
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
