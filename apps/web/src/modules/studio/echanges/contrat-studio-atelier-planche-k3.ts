import {
  champsContrat, cleReferenceModele, listeContrat, objetContrat, referenceModeleValide, texteContrat, type ReferenceModele,
} from "../../../lib/contrats-projet/reference-modele";
import {
  cleEtudeStudio, empreinteStudioValide, memeJeuApprouve, referenceEtudeStudioValide, type ReferenceEtudeStudio,
} from "../../../lib/contrats-projet/reference-etude-studio";

export const FORMAT_K3 = "studio-vers-atelier-planche/1" as const;
export interface ElementK3 { readonly id: string; readonly texte: string }
interface ContenuK3 {
  readonly source: ReferenceEtudeStudio;
  readonly cible: ReferenceModele;
  readonly empreinte: string;
  readonly programme: readonly ElementK3[];
  readonly contraintes: readonly ElementK3[];
  readonly recommandations: readonly ElementK3[];
}
export interface ContratK3 extends ContenuK3 {
  readonly format: typeof FORMAT_K3;
  readonly decision: string;
}
export interface DecisionK3 extends ContenuK3 {
  readonly id: string;
  readonly etat: "approuvee" | "retiree" | "non-validee" | "perimee";
}
export interface PorteeK3 { readonly projetStudio: string; readonly cible: ReferenceModele }
type ErreurK3 = "format-inconnu" | "portee-interdite" | "contenu-invalide" | "decision-non-valide" | "decision-divergente";
export type LectureK3 = { readonly ok: true; readonly contrat: ContratK3 } | { readonly ok: false; readonly erreur: ErreurK3 };
const refus = (erreur: ErreurK3): LectureK3 => ({ ok: false, erreur });
const MAX = 200;
const elementValide = (v: unknown): v is ElementK3 => objetContrat(v) && champsContrat(v, ["id", "texte"]) && texteContrat(v["id"]) && texteContrat(v["texte"], 2000);
const cleElement = (v: ElementK3) => JSON.stringify([v.id, v.texte]);

/** Lecture seule. L'autorité relue vient du consommateur, jamais de l'enveloppe. Aucun changement du modèle. */
export function lireContratK3(v: unknown, attendu: PorteeK3, approuvee: DecisionK3 | null): LectureK3 {
  if (!objetContrat(v) || v["format"] !== FORMAT_K3 || !champsContrat(v, ["format", "decision", "source", "cible", "empreinte", "programme", "contraintes", "recommandations"])) return refus("format-inconnu");
  const { source, cible, empreinte, programme, contraintes, recommandations, decision } = v;
  if (!referenceEtudeStudioValide(source) || !referenceModeleValide(cible) || source.projet !== attendu.projetStudio || cleReferenceModele(cible) !== cleReferenceModele(attendu.cible)) return refus("portee-interdite");
  if (!texteContrat(decision) || !empreinteStudioValide(empreinte) || !listeContrat(programme, MAX, elementValide) || !listeContrat(contraintes, MAX, elementValide) || !listeContrat(recommandations, MAX, elementValide)) return refus("contenu-invalide");
  const elements = [...programme, ...contraintes, ...recommandations];
  if (elements.length === 0 || new Set(elements.map((x) => x.id)).size !== elements.length) return refus("contenu-invalide");
  if (!approuvee || approuvee.etat !== "approuvee" || approuvee.id !== decision) return refus("decision-non-valide");
  if (approuvee.empreinte !== empreinte || cleEtudeStudio(approuvee.source) !== cleEtudeStudio(source) ||
      cleReferenceModele(approuvee.cible) !== cleReferenceModele(cible) ||
      !memeJeuApprouve(approuvee.programme, programme, cleElement) ||
      !memeJeuApprouve(approuvee.contraintes, contraintes, cleElement) ||
      !memeJeuApprouve(approuvee.recommandations, recommandations, cleElement)) return refus("decision-divergente");
  return { ok: true, contrat: structuredClone({ format: FORMAT_K3, decision, source, cible, empreinte, programme, contraintes, recommandations }) };
}
