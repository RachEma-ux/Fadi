import { createHash } from "node:crypto";
import {
  cleEtudeStudio, cleReferenceModele, lireContratK4, lireContratK5, texteContrat,
  type DecisionK4, type DecisionK5, type ElementPortfolio, type FamillePortfolio, type ReferencePortfolio,
} from "@parcours/domain-model";
import type { Tx } from "./step-rows.js";

export interface ContextePortfolio {
  readonly dossier: string;
  readonly projetStudio: string;
  readonly utilisateur: string;
}
export interface SourcePortfolio {
  /** Instantané exact issu de la source qualifiée, pas reconstitué à partir de la décision. */
  readonly contrat: unknown;
  /** Libellé et chemin fournis seulement sous les autorisations actuelles de la source. */
  readonly titre: string;
  readonly revision: string | number;
  readonly chemin: string | null;
}
type Identite = Pick<ReferencePortfolio, "famille" | "decision">;
type Decision = { famille: "k4"; decision: DecisionK4 } | { famille: "k5"; decision: DecisionK5 };
export interface AutoritePortfolio {
  /** Indépendance K4/K5 : un registre absent ne doit pas être présenté comme une liste vide qualifiée. */
  readonly familles: readonly FamillePortfolio[];
  /** Lister uniquement les identifiants éligibles de ce dossier dont la source est accessible. */
  identifiants(tx: Tx, c: ContextePortfolio): Promise<readonly Identite[]>;
  /** Relire la décision au registre d'autorité, sous les mêmes droits et transaction. */
  decision(tx: Tx, c: ContextePortfolio, id: Identite): Promise<Decision | null>;
  /** Relire la version source par une voie distincte ; aucun brouillon/hypothèse/exemple. */
  source(tx: Tx, c: ContextePortfolio, id: Identite): Promise<SourcePortfolio | null>;
}

/** Tant que le registre exact n'existe pas sur la tête intégrée, aucun autre statut ne le remplace. */
export const autoritePortfolioNonQualifiee: AutoritePortfolio | null = null;
export const cleReferencePortfolio = (r: Identite) => JSON.stringify([r.famille, r.decision]);
export const empreintePortfolio = (valeur: unknown) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex");
const ordre = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const lignes = (v: readonly (readonly unknown[])[]): string[] => v.map((ligne) => JSON.stringify(ligne)).sort(ordre);

function presentation(source: SourcePortfolio): Pick<ElementPortfolio, "titre" | "chemin" | "revision"> | null {
  if (!texteContrat(source.titre, 500) || !(texteContrat(source.revision) || (Number.isSafeInteger(source.revision) && Number(source.revision) >= 0))) return null;
  return { titre: source.titre, revision: source.revision, chemin: null };
}
const segment = encodeURIComponent;

export async function qualifierElementPortfolio(tx: Tx, autorite: AutoritePortfolio, c: ContextePortfolio, id: Identite): Promise<ElementPortfolio | null> {
  if (!autorite.familles.includes(id.famille)) return null;
  const decision = await autorite.decision(tx, c, id);
  if (decision?.famille !== id.famille || decision.decision.id !== id.decision || decision.decision.etat !== "approuvee") return null;
  const source = await autorite.source(tx, c, id);
  if (!source) return null;
  const vue = presentation(source);
  if (!vue) return null;
  if (decision.famille === "k5") {
    const lu = lireContratK5(source.contrat, c, decision.decision);
    if (!lu.ok || !lu.contrat.etudes.some(({ ref }) => ref.revision === vue.revision)) return null;
    const k = lu.contrat;
    // Le lien ne peut pointer que sur une révision exacte déjà qualifiée de ce jeu.
    const liens = k.etudes.filter(({ ref }) => ref.revision === vue.revision).map(({ ref }) =>
      `/studio/projets/${segment(ref.projet)}/etudes/${segment(ref.etude)}/variantes/${segment(ref.variante)}?revision=${segment(ref.revision)}`);
    vue.chemin = source.chemin && liens.includes(source.chemin) ? source.chemin : null;
    const textes = [...k.conclusions].sort((a, b) => ordre(a.id, b.id));
    const sha256 = empreintePortfolio([k.format, k.dossier, k.projetStudio, k.decision, vue.titre, vue.revision, lignes(k.etudes.map((e) => [cleEtudeStudio(e.ref), e.empreinte])), lignes(textes.map((e) => [e.id, cleEtudeStudio(e.source), e.texte, e.empreinte]))]);
    return { ...vue, ref: { famille: "k5", decision: id.decision, sha256 }, conclusions: textes.map((e) => e.texte) };
  }
  const lu = lireContratK4(source.contrat, c.dossier, decision.decision);
  if (!lu.ok || !lu.contrat.modeles.some(({ ref }) => ref.revision === vue.revision)) return null;
  const k = lu.contrat;
  // Le catalogue natif relit lui-même ses droits ; ne jamais transmettre un téléchargement ou une URL tierce.
  const documents = `/projets/${segment(c.dossier)}?module=documents`;
  vue.chemin = source.chemin === documents ? documents : null;
  const sha256 = empreintePortfolio([k.format, k.dossier, k.decision, vue.titre, vue.revision, lignes(k.modeles.map((e) => [cleReferenceModele(e.ref), e.sha256])), lignes(k.livrables.map((e) => [e.id, e.revision, cleReferenceModele(e.modele), e.format, e.sha256]))]);
  return { ...vue, ref: { famille: "k4", decision: id.decision, sha256 } };
}
