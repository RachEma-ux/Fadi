/**
 * Administration, transmissions Studio 05 : logique pure de l'écran. Lecture défensive des trois réponses de
 * `/studio05/api/decisions`, corps de la décision et raisons qui la ferment. Une réponse mal formée est ignorée (liste)
 * ou refusée (`null`), jamais complétée.
 */
import { lireRapport, type RapportLu } from "../../modules/studio/analyse-sites/livrer-client";

export type EtatDecision = "non-validee" | "approuvee" | "retiree";
export interface LigneDecision {
  readonly id: string; readonly etat: EtatDecision; readonly projet: string; readonly etude: string; readonly publication: string;
  readonly revision: number; readonly creeLe: string;
  /** Nom du projet ; `null` avec la raison dans `projetEtat`. */
  readonly projetNom: string | null; readonly projetEtat: EtatProjet;
  /** Retrait après approbation (`true`), refus (`false`) ; `null` : l'historique ne le dit pas. */
  readonly dejaApprouvee: boolean | null;
}
export type EtatProjet = "present" | "supprime" | "nom-masque" | "inconnu";
export type EtatAffiche = "non-validee" | "approuvee" | "refusee" | "retiree" | "refusee-ou-retiree";
/** « Refusée » et « Retirée » partagent un état au serveur : l'historique les distingue, sinon l'écran dit les deux. */
export const etatAffiche = (d: Pick<LigneDecision, "etat" | "dejaApprouvee">): EtatAffiche => d.etat !== "retiree" ? d.etat
  : d.dejaApprouvee === null ? "refusee-ou-retiree" : d.dejaApprouvee ? "retiree" : "refusee";
export type EtatReferences = "lisibles" | "source_reference_unavailable" | "recit_reference_unavailable" | "inconnu";
export interface DetailDecision extends LigneDecision {
  readonly empreinte: string; readonly decideLe: string | null; readonly motif: string | null;
  readonly etudeArchivee: boolean; readonly propre: boolean;
  readonly conclusions: readonly { readonly id: string; readonly texte: string | null; readonly empreinte: string | null }[];
  /** `null` : le compte ne lit pas le projet (règle D-2 / UM-4), l'étude est archivée, ou une référence ne se relit plus. */
  readonly rapport: RapportLu | null;
  readonly references: EtatReferences;
  /** Limite d'emprise au sol que porte la publication ; `null` : aucune. */
  readonly limite: LimiteDemandee | null;
}
/** `masquee` : ce compte ne peut pas ouvrir le document ; son approbation n'atteste pas la limite. `reprenable` : remplacée
 * par une limite qui ne tient plus, elle peut être approuvée de nouveau. */
export type LimiteDemandee = { readonly etat: "masquee"; readonly attestee: boolean } | {
  readonly etat: "document-present" | "document-change"; readonly attestee: boolean; readonly reprenable: boolean; readonly valeurM2: number; readonly documentNom: string;
  readonly reference: string; readonly dateDocument: string | null; readonly fichier: { readonly id: string; readonly etape: number } | null;
};

const ETATS: readonly EtatDecision[] = ["non-validee", "approuvee", "retiree"];
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const identifiant = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,17}$/.test(v);

function lireLigne(v: unknown): LigneDecision | null {
  if (!objet(v) || !identifiant(v.id) || !ETATS.includes(v.etat as EtatDecision) || !texte(v.projet) || !identifiant(v.etude)
    || !identifiant(v.publication) || typeof v.revision !== "number" || !Number.isSafeInteger(v.revision) || v.revision < 1 || !texte(v.creeLe)) return null;
  const nom = v.projetEtat === "present" && texte(v.projetNom) ? v.projetNom : null;
  return {
    id: v.id, etat: v.etat as EtatDecision, projet: v.projet, etude: v.etude, publication: v.publication, revision: v.revision, creeLe: v.creeLe,
    projetNom: nom, projetEtat: nom !== null ? "present" : v.projetEtat === "supprime" || v.projetEtat === "nom-masque" ? v.projetEtat : "inconnu",
    dejaApprouvee: typeof v.dejaApprouvee === "boolean" ? v.dejaApprouvee : null,
  };
}

export function lireDecisions(v: unknown): { decisions: LigneDecision[]; suite: string | null } | null {
  if (!objet(v) || !Array.isArray(v.decisions)) return null;
  return { decisions: v.decisions.map(lireLigne).filter((l) => l !== null), suite: identifiant(v.suite) ? v.suite : null };
}

/** Une limite illisible est dite masquée : l'écran n'annonce jamais une attestation qu'il ne peut pas montrer. */
function lireLimite(v: unknown): LimiteDemandee | null {
  if (v === null || v === undefined) return null;
  if (!objet(v)) return { etat: "masquee", attestee: false };
  const attestee = v.attestee === true, d = v.detail;
  if ((v.etat !== "document-present" && v.etat !== "document-change") || !objet(d) || typeof d.valeurM2 !== "number" || !(d.valeurM2 > 0)
    || !texte(d.documentNom) || !texte(d.reference)) return { etat: "masquee", attestee };
  const f = objet(d.fichier) && texte(d.fichier.id) && typeof d.fichier.etape === "number" ? { id: d.fichier.id, etape: d.fichier.etape } : null;
  return {
    etat: v.etat === "document-present" && f ? "document-present" : "document-change", attestee, reprenable: v.reprenable === true && f !== null, valeurM2: d.valeurM2, documentNom: d.documentNom,
    reference: d.reference, dateDocument: texte(d.dateDocument) ? d.dateDocument : null, fichier: f,
  };
}

export function lireDecision(v: unknown): DetailDecision | null {
  const ligne = lireLigne(v);
  if (!ligne || !objet(v) || !texte(v.empreinte) || !Array.isArray(v.conclusions)) return null;
  const conclusions = v.conclusions.map((c: unknown) => objet(c) && texte(c.id)
    ? { id: c.id, texte: texte(c.texte) ? c.texte : null, empreinte: texte(c.empreinte) ? c.empreinte : null } : null);
  if (conclusions.some((c) => c === null)) return null;
  const r = v.referencesCourantes;
  return {
    ...ligne, empreinte: v.empreinte, decideLe: texte(v.decideLe) ? v.decideLe : null, motif: texte(v.motif) ? v.motif : null,
    etudeArchivee: v.etudeArchivee === true, propre: v.propre === true, conclusions: conclusions as DetailDecision["conclusions"],
    rapport: lireRapport(v.publicationFigee),
    references: r === "lisibles" || r === "source_reference_unavailable" || r === "recit_reference_unavailable" ? r : "inconnu",
    limite: lireLimite(v.limite),
  };
}

/** Raisons connues avant le geste. Le serveur les relit toujours. */
export type Blocage = "four_eyes" | "study_archived" | "source_reference_unavailable" | "recit_reference_unavailable";
export const blocageApprobation = (d: DetailDecision): Blocage | null => d.propre ? "four_eyes" : d.etudeArchivee ? "study_archived"
  : d.references === "source_reference_unavailable" || d.references === "recit_reference_unavailable" ? d.references : null;

/** Corps du POST ; `null` si un refus ou un retrait n'a pas de motif (obligatoire à l'écran, demande du 22.12.2026). */
export function corpsDecision(etat: "approuvee" | "retiree", motif: string): { etat: "approuvee" | "retiree"; motif: string | null } | null {
  const m = motif.trim();
  return m === "" ? (etat === "retiree" ? null : { etat, motif: null }) : { etat, motif: m };
}
