import { referencesReluesAvecDroits, type DroitsReferencesContrat } from "./droits-contrat.js";
import { cleEtudeStudio, referenceEtudeStudioValide, type ReferenceEtudeStudio } from "./reference-etude-studio.js";
import {
  champsContrat, cleReferenceModele, listeContrat, objetContrat, referenceModeleValide, texteContrat, type ReferenceModele,
} from "./reference-modele.js";
import { empreinteContratValide, memeJeuApprouve } from "./validation-contrat.js";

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
type ReferenceK3 = ReferenceEtudeStudio | ReferenceModele;
type ErreurK3 = "format-inconnu" | "portee-interdite" | "contenu-invalide" | "decision-non-valide" | "decision-divergente";
export type LectureK3 = { readonly ok: true; readonly contrat: ContratK3 } | { readonly ok: false; readonly erreur: ErreurK3 };
const refus = (erreur: ErreurK3): LectureK3 => ({ ok: false, erreur });
const MAX = 200;
const elementValide = (v: unknown): v is ElementK3 => objetContrat(v)
  && champsContrat(v, ["id", "texte"])
  && texteContrat(v["id"])
  && texteContrat(v["texte"], 2000);
const cleElement = (v: ElementK3) => JSON.stringify([v.id, v.texte]);
const cleReferenceK3 = (v: ReferenceK3) => "origine" in v ? cleReferenceModele(v) : cleEtudeStudio(v);

/** Lit un transfert. Le consommateur fournit la portée, la décision relue et les droits sur chaque référence. */
export function lireContratK3(
  v: unknown,
  attendu: PorteeK3,
  approuvee: DecisionK3 | null,
  droits: DroitsReferencesContrat<ReferenceK3> | null,
): LectureK3 {
  if (!objetContrat(v) || v["format"] !== FORMAT_K3 ||
      !champsContrat(v, ["format", "decision", "source", "cible", "empreinte", "programme", "contraintes", "recommandations"])) {
    return refus("format-inconnu");
  }
  const { source, cible, empreinte, programme, contraintes, recommandations, decision } = v;
  if (!referenceEtudeStudioValide(source) || !referenceModeleValide(cible) ||
      source.projet !== attendu.projetStudio || cleReferenceModele(cible) !== cleReferenceModele(attendu.cible)) {
    return refus("portee-interdite");
  }
  if (!texteContrat(decision) || !empreinteContratValide(empreinte) ||
      !listeContrat(programme, MAX, elementValide) || !listeContrat(contraintes, MAX, elementValide) ||
      !listeContrat(recommandations, MAX, elementValide)) {
    return refus("contenu-invalide");
  }
  const elements = [...programme, ...contraintes, ...recommandations];
  if (elements.length === 0 || new Set(elements.map(x => x.id)).size !== elements.length) return refus("contenu-invalide");
  if (!referencesReluesAvecDroits([source, cible], droits, cleReferenceK3)) return refus("portee-interdite");
  if (!approuvee || approuvee.etat !== "approuvee" || approuvee.id !== decision) return refus("decision-non-valide");
  if (approuvee.empreinte !== empreinte || cleEtudeStudio(approuvee.source) !== cleEtudeStudio(source) ||
      cleReferenceModele(approuvee.cible) !== cleReferenceModele(cible) ||
      !memeJeuApprouve(approuvee.programme, programme, cleElement) ||
      !memeJeuApprouve(approuvee.contraintes, contraintes, cleElement) ||
      !memeJeuApprouve(approuvee.recommandations, recommandations, cleElement)) {
    return refus("decision-divergente");
  }
  return { ok: true, contrat: structuredClone({ format: FORMAT_K3, decision, source, cible, empreinte, programme, contraintes, recommandations }) };
}
