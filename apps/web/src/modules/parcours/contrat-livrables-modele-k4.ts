import {
  champsContrat, cleReferenceModele, listeContrat, objetContrat, referenceModeleValide, revisionContrat, texteContrat, type ReferenceModele,
} from "../../lib/contrats-projet/reference-modele";

export const FORMAT_K4 = "atelier-planche-vers-parcours/1" as const;
type ModeleK4 = { readonly ref: ReferenceModele; readonly sha256: string };
type LivrableK4 = {
  readonly id: string;
  readonly revision: ReferenceModele["revision"];
  readonly modele: ReferenceModele;
  readonly format: "ifc" | "glb" | "pdf" | "svg" | "dxf" | "csv" | "png";
  readonly sha256: string;
};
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
const estSha256 = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const cleModele = (m: ModeleK4) => JSON.stringify([cleReferenceModele(m.ref), m.sha256]);
const cleRevision = (l: LivrableK4) => JSON.stringify([l.id, l.revision]);
const cleLivrable = (l: LivrableK4) => JSON.stringify([cleRevision(l), cleReferenceModele(l.modele), l.format, l.sha256]);

function modeleValide(v: unknown): v is ModeleK4 {
  return objetContrat(v) && champsContrat(v, ["ref", "sha256"])
    && referenceModeleValide(v["ref"]) && estSha256(v["sha256"]);
}

function livrableValide(v: unknown): v is LivrableK4 {
  return objetContrat(v) && champsContrat(v, ["id", "revision", "modele", "format", "sha256"])
    && texteContrat(v["id"]) && revisionContrat(v["revision"])
    && referenceModeleValide(v["modele"]) && FORMATS.has(v["format"]) && estSha256(v["sha256"]);
}

function memeJeu<T>(a: readonly T[], b: readonly T[], cle: (v: T) => string): boolean {
  const ka = new Set(a.map(cle)), kb = new Set(b.map(cle));
  return ka.size === a.length && kb.size === b.length && a.length === b.length && [...ka].every((x) => kb.has(x));
}

/**
 * Lecture contrôlée : le propriétaire du contexte fournit la portée attendue et une décision déjà relue
 * par son service d'autorité. Le JSON importé n'est jamais, tout seul, un droit d'accès ni une preuve.
 * Aucun changement d'étape, de dossier, de droits, ni téléchargement ne découle de cette lecture.
 */
export function lireContratK4(v: unknown, dossierAttendu: string, decisionRelue: DecisionK4 | null): LectureK4 {
  if (!objetContrat(v) || v["format"] !== FORMAT_K4 || !champsContrat(v, ["format", "dossier", "decision", "modeles", "livrables"])) return refus("format-inconnu");
  const dossier = v["dossier"], decision = v["decision"], modeles = v["modeles"], livrables = v["livrables"];
  if (!texteContrat(dossier) || dossier !== dossierAttendu) return refus("dossier-interdit");
  if (!texteContrat(decision)) return refus("decision-non-valide");
  if (!listeContrat(modeles, MAX_PIECES, modeleValide) || modeles.length === 0
    || !listeContrat(livrables, MAX_PIECES, livrableValide)) return refus("piece-invalide");
  const refs = new Set(modeles.map((m) => cleReferenceModele(m.ref)));
  if (refs.size !== modeles.length || new Set(livrables.map(cleRevision)).size !== livrables.length
    || livrables.some((l) => !refs.has(cleReferenceModele(l.modele)))) return refus("piece-invalide");
  if (!decisionRelue || decisionRelue.etat !== "approuvee" || decisionRelue.id !== decision || decisionRelue.dossier !== dossier) return refus("decision-non-valide");
  if (!memeJeu(modeles, decisionRelue.modeles, cleModele) || !memeJeu(livrables, decisionRelue.livrables, cleLivrable)) return refus("decision-divergente");
  return { ok: true, contrat: structuredClone({ format: FORMAT_K4, dossier, decision, modeles, livrables }) };
}
