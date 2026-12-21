import { createHash } from "node:crypto";
import { cleEtudeStudio, cleReferenceModele, lireContratK4, texteContrat, type ContenuK5, type ContratK4, type DecisionK4, type DroitsReferencesContrat, type ElementPortfolio, type FamillePortfolio, type ReferenceK4, type ReferencePortfolio } from "@parcours/domain-model";
import { lireHandoffK5, type AutoriteHandoffK5, type ContexteHandoffK5, type DecisionHandoffK5, type PublicationHandoffK5 } from "@parcours/domain-model/etudes-studio";
import type { Tx } from "./step-rows.js";

export interface ContextePortfolio {
  readonly dossier: string;
  readonly projetStudio: string;
  readonly utilisateur: string;
}

export type IdentitePortfolio = Pick<ReferencePortfolio, "famille" | "decision">;
type ModeleK4 = ContratK4["modeles"][number];
type EtudeK5 = ContenuK5["etudes"][number];

interface PresentationPortfolio<T> {
  readonly reference: T;
  readonly titre: string;
  readonly chemin: string | null;
}

type SourceK4 = { readonly famille: "k4"; readonly contrat: unknown; readonly presentation: PresentationPortfolio<ModeleK4> };
type SourceK5 = {
  readonly famille: "k5";
  readonly handoff: unknown;
  readonly publication: PublicationHandoffK5;
  readonly presentation: PresentationPortfolio<EtudeK5>;
};
export type SourcePortfolio = SourceK4 | SourceK5;

export type DecisionPortfolio = { readonly famille: "k4"; readonly decision: DecisionK4 }
  | { readonly famille: "k5"; readonly decision: DecisionHandoffK5 };

type DroitsK5 = Pick<AutoriteHandoffK5, "etape" | "droitsHandoff" | "droitsK5"> & {
  readonly famille: "k5";
  readonly contexte: ContexteHandoffK5;
};
export type DroitsPortfolio = { readonly famille: "k4"; readonly references: DroitsReferencesContrat<ReferenceK4> | null } | DroitsK5;

/** Chaque lecture est résolue par l'autorité dans la transaction du dossier. */
export interface AutoritePortfolio {
  readonly familles: readonly FamillePortfolio[];
  identifiants(tx: Tx, contexte: ContextePortfolio): Promise<readonly IdentitePortfolio[]>;
  decision(tx: Tx, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<DecisionPortfolio | null>;
  droits(tx: Tx, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<DroitsPortfolio | null>;
  source(tx: Tx, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<SourcePortfolio | null>;
}

/** Aucune autorité de production ne rattache encore les publications aux décisions et destinataires. */
export const autoritePortfolioNonQualifiee: AutoritePortfolio | null = null;
export const cleReferencePortfolio = (r: IdentitePortfolio) => JSON.stringify([r.famille, r.decision]);
export const empreintePortfolio = (valeur: unknown) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex");

const ordre = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const lignes = (v: readonly (readonly unknown[])[]) => v.map((ligne) => JSON.stringify(ligne)).sort(ordre);
const identiteModele = ({ ref, sha256 }: ModeleK4) => [cleReferenceModele(ref), sha256];
const identiteEtude = ({ ref, empreinte }: EtudeK5) => [cleEtudeStudio(ref), empreinte];
const segment = encodeURIComponent;

function qualifierK4(source: SourceK4, decision: DecisionK4, droits: DroitsReferencesContrat<ReferenceK4> | null, dossier: string): ElementPortfolio | null {
  const lecture = lireContratK4(source.contrat, dossier, decision, droits);
  if (!lecture.ok) return null;
  const contrat = lecture.contrat;
  const { reference, titre, chemin } = source.presentation;
  const [cle, empreinte] = identiteModele(reference);
  if (!texteContrat(titre, 500) || !contrat.modeles.some((m) => cleReferenceModele(m.ref) === cle && m.sha256 === empreinte)) return null;

  const documents = `/projets/${segment(dossier)}?module=documents`;
  const sha256 = empreintePortfolio([
    contrat.format, contrat.dossier, contrat.decision, titre, cle, empreinte,
    lignes(contrat.modeles.map(identiteModele)),
    lignes(contrat.livrables.map((e) => [e.id, e.revision, cleReferenceModele(e.modele), e.format, e.sha256])),
  ]);
  return { ref: { famille: "k4", decision: contrat.decision, sha256 }, titre, revision: reference.ref.revision, chemin: chemin === documents ? documents : null };
}

function qualifierK5(source: SourceK5, decision: DecisionHandoffK5, droits: DroitsK5): ElementPortfolio | null {
  const lecture = lireHandoffK5(source.handoff, droits.contexte, {
    etape: droits.etape,
    publication: (ref) => source.publication.publication.id === ref.id && source.publication.publication.revision === ref.revision
      ? source.publication : null,
    decision: (ref) => decision.publication.id === ref.id && decision.publication.revision === ref.revision ? decision : null,
    droitsHandoff: droits.droitsHandoff,
    droitsK5: droits.droitsK5,
  });
  if (!lecture.ok) return null;
  const { handoff, contenu, empreinteManifeste, etape } = lecture;
  const { reference, titre, chemin } = source.presentation;
  const [cle, empreinte] = identiteEtude(reference);
  if (!texteContrat(titre, 500) || !contenu.etudes.some((e) => cleEtudeStudio(e.ref) === cle && e.empreinte === empreinte)) return null;

  const { projet, etude, variante, revision } = reference.ref;
  const lien = `/studio/projets/${segment(projet)}/etudes/${segment(etude)}/variantes/${segment(variante)}?revision=${segment(revision)}`;
  const conclusions = [...contenu.conclusions].sort((a, b) => ordre(a.id, b.id));
  const sha256 = empreintePortfolio([
    handoff.format, handoff.publication.id, handoff.publication.revision, empreinteManifeste, handoff.transfert.requeteId,
    handoff.transfert.destinataireId, handoff.transfert.espaceSource, handoff.transfert.usage, etape,
    contenu.dossier, contenu.projetStudio, contenu.decision, titre, cle, empreinte,
    lignes(contenu.etudes.map(identiteEtude)),
    lignes(conclusions.map((c) => [c.id, cleEtudeStudio(c.source), c.texte, c.empreinte])),
  ]);
  return {
    ref: { famille: "k5", decision: contenu.decision, sha256 },
    titre, revision, chemin: chemin === lien ? lien : null, conclusions: conclusions.map((c) => c.texte),
  };
}

export async function qualifierElementPortfolio(tx: Tx, autorite: AutoritePortfolio, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<ElementPortfolio | null> {
  if (!texteContrat(contexte.dossier) || contexte.dossier !== contexte.projetStudio || !texteContrat(contexte.utilisateur) ||
      !autorite.familles.includes(id.famille)) return null;

  const approbation = await autorite.decision(tx, contexte, id);
  if (approbation?.famille !== id.famille) return null;
  const decision = approbation.famille === "k4" ? approbation.decision : approbation.decision.decision;
  if (decision.id !== id.decision || decision.etat !== "approuvee") return null;
  const droits = await autorite.droits(tx, contexte, id);
  if (droits?.famille !== id.famille) return null;
  if (droits.famille === "k5" && (droits.contexte.dossier !== contexte.dossier || droits.contexte.projetStudio !== contexte.projetStudio ||
      droits.contexte.destinataireId !== contexte.utilisateur)) return null;
  const source = await autorite.source(tx, contexte, id);
  if (source?.famille === "k4" && approbation.famille === "k4" && droits.famille === "k4") {
    return qualifierK4(source, approbation.decision, droits.references, contexte.dossier);
  }
  if (source?.famille === "k5" && approbation.famille === "k5" && droits.famille === "k5") {
    return qualifierK5(source, approbation.decision, droits);
  }
  return null;
}
