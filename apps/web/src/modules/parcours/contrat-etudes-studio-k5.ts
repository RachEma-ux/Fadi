import { champsContrat, listeContrat, objetContrat, texteContrat } from "../../lib/contrats-projet/reference-modele";
import {
  cleEtudeStudio, empreinteStudioValide, memeJeuApprouve, referenceEtudeStudioValide, type ReferenceEtudeStudio,
} from "../../lib/contrats-projet/reference-etude-studio";

export const FORMAT_K5 = "studio-vers-parcours/1" as const;
export type EtudeK5 = { readonly ref: ReferenceEtudeStudio; readonly empreinte: string };
export type ConclusionK5 = { readonly id: string; readonly source: ReferenceEtudeStudio; readonly texte: string; readonly empreinte: string };
interface ContenuK5 {
  readonly dossier: string;
  readonly projetStudio: string;
  readonly etudes: readonly EtudeK5[];
  readonly conclusions: readonly ConclusionK5[];
}
export interface ContratK5 extends ContenuK5 { readonly format: typeof FORMAT_K5; readonly decision: string }
export interface DecisionK5 extends ContenuK5 {
  readonly id: string;
  readonly etat: "approuvee" | "retiree" | "non-validee" | "perimee";
}
export interface PorteeK5 { readonly dossier: string; readonly projetStudio: string }
type ErreurK5 = "format-inconnu" | "portee-interdite" | "contenu-invalide" | "decision-non-valide" | "decision-divergente";
export type LectureK5 = { readonly ok: true; readonly contrat: ContratK5 } | { readonly ok: false; readonly erreur: ErreurK5 };
const refus = (erreur: ErreurK5): LectureK5 => ({ ok: false, erreur });

const estEtude = (v: unknown): v is EtudeK5 => objetContrat(v) && champsContrat(v, ["ref", "empreinte"])
  && referenceEtudeStudioValide(v["ref"]) && empreinteStudioValide(v["empreinte"]);
const estConclusion = (v: unknown): v is ConclusionK5 => objetContrat(v) && champsContrat(v, ["id", "source", "texte", "empreinte"])
  && texteContrat(v["id"]) && referenceEtudeStudioValide(v["source"]) && texteContrat(v["texte"], 2000) && empreinteStudioValide(v["empreinte"]);
const cleEtude = (e: EtudeK5) => JSON.stringify([cleEtudeStudio(e.ref), e.empreinte]);
const cleConclusion = (c: ConclusionK5) => JSON.stringify([c.id, cleEtudeStudio(c.source), c.texte, c.empreinte]);

/** Le dossier, le projet et la décision sont fixés ou relus par le consommateur. Pas de diffusion ni de navigation. */
export function lireContratK5(v: unknown, attendu: PorteeK5, approbation: DecisionK5 | null): LectureK5 {
  if (!objetContrat(v) || v["format"] !== FORMAT_K5 || !champsContrat(v, ["format", "decision", "dossier", "projetStudio", "etudes", "conclusions"])) return refus("format-inconnu");
  const { decision, dossier, projetStudio, etudes, conclusions } = v;
  if (!texteContrat(dossier) || !texteContrat(projetStudio) || dossier !== attendu.dossier || projetStudio !== attendu.projetStudio) return refus("portee-interdite");
  if (!texteContrat(decision) || !listeContrat(etudes, 300, estEtude) || !listeContrat(conclusions, 1000, estConclusion) || etudes.length === 0) return refus("contenu-invalide");
  const refs = new Set(etudes.map((e) => cleEtudeStudio(e.ref)));
  if (refs.size !== etudes.length || new Set(conclusions.map((c) => c.id)).size !== conclusions.length ||
      etudes.some((e) => e.ref.projet !== projetStudio) || conclusions.some((c) => !refs.has(cleEtudeStudio(c.source)))) return refus("contenu-invalide");
  if (!approbation || approbation.etat !== "approuvee" || approbation.id !== decision) return refus("decision-non-valide");
  if (approbation.dossier !== dossier || approbation.projetStudio !== projetStudio ||
      !memeJeuApprouve(approbation.etudes, etudes, cleEtude) || !memeJeuApprouve(approbation.conclusions, conclusions, cleConclusion)) return refus("decision-divergente");
  return { ok: true, contrat: structuredClone({ format: FORMAT_K5, decision, dossier, projetStudio, etudes, conclusions }) };
}
