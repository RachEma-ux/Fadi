import {
  champsContrat, cleReferenceModele, listeContrat, objetContrat, referenceModeleValide, revisionContrat, texteContrat, type ReferenceModele,
} from "./reference-modele.js";
import { referencesReluesAvecDroits, type DroitsReferencesContrat } from "./droits-contrat.js";
import { empreinteContratValide, memeJeuApprouve } from "./validation-contrat.js";

export const FORMAT_K4 = "atelier-planche-vers-parcours/1" as const;
type ModeleK4 = { readonly ref: ReferenceModele; readonly sha256: string };
type LivrableK4 = {
  readonly id: string;
  readonly revision: ReferenceModele["revision"];
  readonly modele: ReferenceModele;
  readonly format: "ifc" | "glb" | "pdf" | "svg" | "dxf" | "csv" | "png";
  readonly sha256: string;
};
export type ReferenceK4 = ModeleK4 | LivrableK4;
export interface ContratK4 {
  readonly format: typeof FORMAT_K4;
  readonly dossier: string;
  /** Référence opaque à une décision d'approbation, jamais un statut déclaré par l'émetteur. */
  readonly decision: string;
  readonly modeles: readonly ModeleK4[];
  readonly livrables: readonly LivrableK4[];
}
export type DecisionK4 = {
  readonly id: string;
  readonly dossier: string;
  readonly etat: "approuvee" | "retiree" | "non-validee";
  readonly modeles: readonly ModeleK4[];
  readonly livrables: readonly LivrableK4[];
};
type ErreurK4 = "format-inconnu" | "dossier-interdit" | "piece-invalide" | "decision-non-valide" | "decision-divergente";
export type LectureK4 = { readonly ok: true; readonly contrat: ContratK4 } | { readonly ok: false; readonly erreur: ErreurK4 };
const refus = (erreur: ErreurK4): LectureK4 => ({ ok: false, erreur });
const MAX_PIECES = 1_000;
const FORMATS = new Set<unknown>(["ifc", "glb", "pdf", "svg", "dxf", "csv", "png"]);
const cleModele = (m: ModeleK4) => JSON.stringify([cleReferenceModele(m.ref), m.sha256]);
const cleRevision = (l: LivrableK4) => JSON.stringify([l.id, l.revision]);
const cleLivrable = (l: LivrableK4) => JSON.stringify([cleRevision(l), cleReferenceModele(l.modele), l.format, l.sha256]);
const cleReferenceK4 = (reference: ReferenceK4) => "ref" in reference
  ? cleModele(reference)
  : cleLivrable(reference);

function modeleValide(v: unknown): v is ModeleK4 {
  return objetContrat(v) && champsContrat(v, ["ref", "sha256"])
    && referenceModeleValide(v["ref"]) && empreinteContratValide(v["sha256"]);
}

function livrableValide(v: unknown): v is LivrableK4 {
  return objetContrat(v) && champsContrat(v, ["id", "revision", "modele", "format", "sha256"])
    && texteContrat(v["id"]) && revisionContrat(v["revision"])
    && referenceModeleValide(v["modele"]) && FORMATS.has(v["format"]) && empreinteContratValide(v["sha256"]);
}

/**
 * Lecture contrôlée : le propriétaire du contexte fournit la portée attendue et une décision déjà relue
 * par son service d’autorité et les relectures de références sous les droits de l’auteur et du destinataire.
 * Aucun changement d'étape, de dossier, de droits, ni téléchargement ne découle de cette lecture.
 */
export function lireContratK4(
  v: unknown,
  dossierAttendu: string,
  decisionRelue: DecisionK4 | null,
  droits: DroitsReferencesContrat<ReferenceK4> | null,
): LectureK4 {
  if (!objetContrat(v) || v["format"] !== FORMAT_K4 || !champsContrat(v, ["format", "dossier", "decision", "modeles", "livrables"])) return refus("format-inconnu");
  const dossier = v["dossier"], decision = v["decision"], modeles = v["modeles"], livrables = v["livrables"];
  if (!texteContrat(dossier) || dossier !== dossierAttendu) return refus("dossier-interdit");
  if (!texteContrat(decision)) return refus("decision-non-valide");
  if (!listeContrat(modeles, MAX_PIECES, modeleValide) || modeles.length === 0
    || !listeContrat(livrables, MAX_PIECES, livrableValide)) return refus("piece-invalide");
  const refs = new Set(modeles.map((m) => cleReferenceModele(m.ref)));
  if (refs.size !== modeles.length || new Set(livrables.map(cleRevision)).size !== livrables.length
    || livrables.some((l) => !refs.has(cleReferenceModele(l.modele)))) return refus("piece-invalide");
  if (!referencesReluesAvecDroits([...modeles, ...livrables], droits, cleReferenceK4)) {
    return refus("dossier-interdit");
  }
  if (!decisionRelue || decisionRelue.etat !== "approuvee" || decisionRelue.id !== decision || decisionRelue.dossier !== dossier) return refus("decision-non-valide");
  if (!memeJeuApprouve(modeles, decisionRelue.modeles, cleModele) || !memeJeuApprouve(livrables, decisionRelue.livrables, cleLivrable)) return refus("decision-divergente");
  return { ok: true, contrat: structuredClone({ format: FORMAT_K4, dossier, decision, modeles, livrables }) };
}
