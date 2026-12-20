import type { ModeleAtelier, Occurrence } from "../modele.js";
import { estLongueur, estPoint2 } from "../unites.js";

import { PROPRIETE_VOLEE_ATELIER } from "../escalier-volee.js";

type Lien = { etat: "atteste"; id: string } | { etat: "NE"; motif: "non-declare" | "reference-inconnue" | "reference-divergente" };
export type MotifRepresentationEscalier =
  "reference-plan-sans-corps" | "geometrie-non-evaluee" | "representation-non-produite-technique";

export const MOTIFS_ESCALIER: Record<MotifRepresentationEscalier, string> = {
  "reference-plan-sans-corps": "Référence de plan déclarée, sans corps par convention",
  "geometrie-non-evaluee": "Géométrie de l’escalier non évaluée : paramètres nécessaires absents ou invalides",
  "representation-non-produite-technique": "Représentation non produite : le maillage d’export n’a rendu aucun triangle malgré des entrées géométriques explicites",
};

export interface LigneEtatEscalierIfc {
  occurrenceId: string;
  /** Indication de groupe déclarée ; une étiquette répétée ne constitue pas, seule, un groupe d’objets résolu. */
  groupeDeclare: string | null;
  groupeNatif: Lien;
  volee: Lien;
  depart: Lien;
  arrivee: Lien;
  corps: "produit" | "sans-corps";
  motif: MotifRepresentationEscalier | null;
}

function lireLien(table: Record<string, { id: string }>, id: string | null): Lien {
  if (!id) return { etat: "NE", motif: "non-declare" };
  return Object.hasOwn(table, id) && table[id]?.id === id
    ? { etat: "atteste", id } : { etat: "NE", motif: "reference-inconnue" };
}

export function indexerArriveesEscaliers(etat: ModeleAtelier): ReadonlyMap<string, ReadonlySet<string>> {
  const liens = new Map<string, Set<string>>();
  for (const relation of Object.values(etat.relations)) {
    if (relation.kind !== "relie" || etat.objets[relation.sourceId]?.classe !== "escalier") continue;
    const cibles = liens.get(relation.sourceId) ?? new Set<string>();
    cibles.add(relation.targetId);
    liens.set(relation.sourceId, cibles);
  }
  return liens;
}

/** Diagnostic en lecture seule : ne complète jamais la géométrie IFC ni les quantités de la source. */
export function lireEtatEscalierIfc(etat: ModeleAtelier, o: Occurrence<"escalier">, corpsProduit: boolean,
  arrivees: ReadonlyMap<string, ReadonlySet<string>>): LigneEtatEscalierIfc {
  const p = o.params;
  const groupeDeclare = p.groupe?.trim() ? p.groupe : null;
  const groupeNatif = lireLien(etat.groupes, o.groupeId);
  const attestation = Object.hasOwn(o.proprietes, PROPRIETE_VOLEE_ATELIER) ? o.proprietes[PROPRIETE_VOLEE_ATELIER] : undefined;
  const v = attestation?.valeur;
  const marque = typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const volee: Lien = attestation === undefined ? { etat: "NE", motif: "non-declare" }
    : (attestation.provenance === "regle" && attestation.statut === "verifiee" && groupeNatif.etat === "atteste"
        && groupeDeclare !== null && marque["occurrenceId"] === o.id && marque["groupeId"] === groupeNatif.id
        && marque["groupeEscalier"] === groupeDeclare)
      ? { etat: "atteste", id: o.id } : { etat: "NE", motif: "reference-divergente" };
  const departInitial = lireLien(etat.niveaux, p.niveauDepartId);
  const depart: Lien = departInitial.etat === "atteste" && departInitial.id !== o.niveauId
    ? { etat: "NE", motif: "reference-divergente" } : departInitial;
  const arriveeInitiale = lireLien(etat.niveaux, p.niveauArriveeId);
  const explicites = arrivees.get(o.id);
  const arrivee: Lien = explicites && (explicites.size !== 1 || arriveeInitiale.etat !== "atteste" || !explicites.has(arriveeInitiale.id))
    ? { etat: "NE", motif: "reference-divergente" } : arriveeInitiale;

  const geometrieLue = estPoint2(p.a) && estPoint2(p.b) && Math.hypot(p.a.x - p.b.x, p.a.y - p.b.y) > 0
    && estLongueur(p.largeur) && p.largeur.value > 0
    && estLongueur(p.hauteurAFranchir) && p.hauteurAFranchir.value > 0
    && estLongueur(p.decalageBase) && depart.etat === "atteste";
  const motif: MotifRepresentationEscalier | null = p.referencePlanSeulement && !corpsProduit ? "reference-plan-sans-corps"
    : !geometrieLue ? "geometrie-non-evaluee"
    : !corpsProduit ? "representation-non-produite-technique" : null;
  return { occurrenceId: o.id, groupeDeclare, groupeNatif, volee, depart, arrivee, corps: corpsProduit ? "produit" : "sans-corps", motif };
}
