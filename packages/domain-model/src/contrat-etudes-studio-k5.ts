import { referencesReluesAvecDroits, type DroitsReferencesContrat } from "./droits-contrat.js";
import { cleEtudeStudio, referenceEtudeStudioValide, type ReferenceEtudeStudio } from "./reference-etude-studio.js";
import { champsContrat, listeContrat, objetContrat, texteContrat } from "./reference-modele.js";
import { empreinteContratValide, memeJeuApprouve } from "./validation-contrat.js";

type EtudeK5 = { readonly ref: ReferenceEtudeStudio; readonly empreinte: string };
type ConclusionK5 = { readonly id: string; readonly source: ReferenceEtudeStudio; readonly texte: string; readonly empreinte: string };
export type ReferenceK5 = EtudeK5 | ConclusionK5;

export interface PorteeK5 { readonly dossier: string; readonly projetStudio: string }

export interface ContenuK5 extends PorteeK5 {
  readonly decision: string;
  readonly etudes: readonly EtudeK5[];
  readonly conclusions: readonly ConclusionK5[];
}

export interface DecisionK5 extends Omit<ContenuK5, "decision"> {
  readonly id: string;
  readonly etat: "approuvee" | "retiree" | "non-validee" | "perimee";
}

type ErreurK5 = "portee-interdite" | "contenu-invalide" | "decision-non-valide" | "decision-divergente";
export type LectureK5 = { readonly ok: true; readonly contenu: ContenuK5 } | { readonly ok: false; readonly erreur: ErreurK5 };
const refus = (erreur: ErreurK5): LectureK5 => ({ ok: false, erreur });

const MAX_ETUDES = 300;
const MAX_CONCLUSIONS = 1000;
const MAX_TEXTE = 2000;
const estEtude = (v: unknown): v is EtudeK5 => objetContrat(v) && champsContrat(v, ["ref", "empreinte"])
  && referenceEtudeStudioValide(v["ref"]) && empreinteContratValide(v["empreinte"]);
const estConclusion = (v: unknown): v is ConclusionK5 => objetContrat(v) && champsContrat(v, ["id", "source", "texte", "empreinte"])
  && texteContrat(v["id"]) && referenceEtudeStudioValide(v["source"]) && texteContrat(v["texte"], MAX_TEXTE) && empreinteContratValide(v["empreinte"]);

const cleEtude = (e: EtudeK5) => JSON.stringify(["etude", cleEtudeStudio(e.ref), e.empreinte]);
const cleConclusion = (c: ConclusionK5) => JSON.stringify(["conclusion", c.id, cleEtudeStudio(c.source), c.texte, c.empreinte]);
function cleReferenceK5(reference: ReferenceK5): string {
  if (estEtude(reference)) return cleEtude(reference);
  if (estConclusion(reference)) return cleConclusion(reference);
  return "";
}

/** Contenu de la publication relue. La portée, la décision et les deux relectures autorisées viennent du serveur. */
export function lireContenuK5(
  v: unknown,
  attendu: PorteeK5,
  approbation: DecisionK5 | null,
  droits: DroitsReferencesContrat<ReferenceK5> | null,
): LectureK5 {
  if (!objetContrat(v) || !champsContrat(v, ["decision", "dossier", "projetStudio", "etudes", "conclusions"])) return refus("contenu-invalide");
  const { decision, dossier, projetStudio, etudes, conclusions } = v;
  if (!texteContrat(dossier) || !texteContrat(projetStudio) || dossier !== projetStudio ||
      dossier !== attendu.dossier || projetStudio !== attendu.projetStudio) return refus("portee-interdite");
  if (!texteContrat(decision) || !listeContrat(etudes, MAX_ETUDES, estEtude) || etudes.length === 0 ||
      !listeContrat(conclusions, MAX_CONCLUSIONS, estConclusion)) return refus("contenu-invalide");

  const refs = new Set(etudes.map((e) => cleEtudeStudio(e.ref)));
  if (refs.size !== etudes.length || new Set(conclusions.map((c) => c.id)).size !== conclusions.length ||
      etudes.some((e) => e.ref.projet !== projetStudio) || conclusions.some((c) => !refs.has(cleEtudeStudio(c.source)))) return refus("contenu-invalide");
  if (!referencesReluesAvecDroits([...etudes, ...conclusions], droits, cleReferenceK5)) return refus("portee-interdite");

  if (!approbation || approbation.etat !== "approuvee" || approbation.id !== decision) return refus("decision-non-valide");
  if (approbation.dossier !== dossier || approbation.projetStudio !== projetStudio ||
      !listeContrat(approbation.etudes, MAX_ETUDES, estEtude) || !listeContrat(approbation.conclusions, MAX_CONCLUSIONS, estConclusion) ||
      !memeJeuApprouve(approbation.etudes, etudes, cleEtude) || !memeJeuApprouve(approbation.conclusions, conclusions, cleConclusion)) return refus("decision-divergente");
  return { ok: true, contenu: structuredClone({ decision, dossier, projetStudio, etudes, conclusions }) };
}
