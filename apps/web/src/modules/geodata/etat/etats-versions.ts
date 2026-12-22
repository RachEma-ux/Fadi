/**
 * Plan de branchement B2 (audit du 22.12.2026) : état des versions d'une carte ouverte, lu par `GET /versions/etats`.
 *
 * Une carte enregistrée reçoit la disponibilité de ses couches avec la carte. Une couche ajoutée depuis, ou une carte
 * reprise d'une adresse ou d'une vue enregistrée, n'en a pas : sa version est demandée au serveur, qui dit si elle est
 * publiée (et si une version plus récente existe), retirée (avec son motif) ou inconnue de ce compte. Rien n'est déduit
 * dans le navigateur : sans réponse, la couche reste sans avis.
 */
import type { Composition } from "@parcours/geodata-model";
import type { Disponibilite } from "../client";

export type EtatVersionRecu =
  | { id: string; etat: "publiee"; versionPlusRecente: string | null }
  | { id: string; etat: "retiree"; motifRetrait: string }
  | { id: string; etat: "inconnue" };

/** Le serveur accepte 1 à 20 identifiants par demande. */
export const VERSIONS_PAR_DEMANDE = 20;

export const MOTIF_VERSION_INCONNUE = "Couche absente ou non accessible à ce compte ; sa référence est conservée.";

/** Versions des couches sans disponibilité connue (ni de la carte enregistrée, ni d'une lecture déjà faite). */
export function versionsAVerifier(composition: Composition, connues: Readonly<Record<string, Disponibilite>>, lues: ReadonlyMap<string, EtatVersionRecu>): string[][] {
  const ids = [...new Set(composition.couches.filter((k) => !connues[k.coucheId] && !lues.has(k.versionId)).map((k) => k.versionId))];
  const paquets: string[][] = [];
  for (let i = 0; i < ids.length; i += VERSIONS_PAR_DEMANDE) paquets.push(ids.slice(i, i + VERSIONS_PAR_DEMANDE));
  return paquets;
}

/** Même lecture que le serveur pour une carte enregistrée (`disponibilites` de `routes/geodata/cartes.ts`). */
export function disponibiliteDeVersion(e: EtatVersionRecu): Disponibilite {
  if (e.etat === "inconnue") return { etat: "inaccessible", motif: MOTIF_VERSION_INCONNUE };
  if (e.etat === "retiree") return { etat: "retiree", motif: `Version retirée : ${e.motifRetrait}` };
  return { etat: "disponible", versionPlusRecente: e.versionPlusRecente };
}

/** Disponibilité de la carte, complétée par les versions lues : la carte enregistrée fait foi pour ses couches. */
export function disponibiliteComplete(composition: Composition, connues: Readonly<Record<string, Disponibilite>>, lues: ReadonlyMap<string, EtatVersionRecu>): Record<string, Disponibilite> {
  const r: Record<string, Disponibilite> = { ...connues };
  for (const k of composition.couches) {
    if (r[k.coucheId]) continue;
    const e = lues.get(k.versionId);
    if (e) r[k.coucheId] = disponibiliteDeVersion(e);
  }
  return r;
}
