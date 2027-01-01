import { createHash } from "node:crypto";
import {
  cleEtudeStudio, cleReferenceModele, diagrammesCitesSite, idDecisionK5Studio05, lectureZoneSite, lireContenuK5, lireContratK4, lireHandoffK5, memePublication,
  memePublicationSite, referenceK5Publication, referenceK5PublicationSite, texteContrat,
  type AutoriteHandoffK5, type ContenuK5, type ContexteHandoffK5, type ContratK4, type ContourForme,
  type DecisionHandoffK5, type DecisionK4, type DecisionK5, type DiagrammePortfolio, type DroitsReferencesContrat, type ElementPortfolio,
  type FamillePortfolio, type PorteeK5, type PublicationEconomique, type PublicationHandoffK5, type PublicationSite,
  type ReferenceK4, type ReferenceK5, type ReferencePortfolio,
} from "@parcours/domain-model";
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
/** Publication figée de Studio 05 (ASP-L14d) : relue telle qu'enregistrée, avec le contenu K5 proposé. */
type SourceStudio05 = {
  readonly famille: "k5";
  readonly origine: "studio05";
  readonly publicationId: string;
  readonly publication: PublicationSite;
  readonly contenu: unknown;
  /** Auteur de la publication : lui seul lit l'adresse des diagrammes cités ; tout autre lecteur lit « réservé ». */
  readonly auteur?: string;
  /** Ce lecteur peut-il exporter le projet ? Absent : non, la zone d'étude est alors dite non montrée. */
  readonly exporte?: boolean;
  /** E90 : contour montré par l'auteur, lu seulement si ce lecteur peut exporter le projet ; hors de toute empreinte. */
  readonly forme?: ContourForme;
};
/** Publication figée de Studio 06 (ECO-L08b-3) : relue telle qu'enregistrée, avec le contenu K5 proposé. */
type SourceStudio06 = {
  readonly famille: "k5";
  readonly origine: "studio06";
  readonly publicationId: string;
  readonly publication: PublicationEconomique;
  readonly contenu: unknown;
};
export type SourcePortfolio = SourceK4 | SourceK5 | SourceStudio05 | SourceStudio06;

export type DecisionPortfolio = { readonly famille: "k4"; readonly decision: DecisionK4 }
  | { readonly famille: "k5"; readonly decision: DecisionHandoffK5 }
  | { readonly famille: "k5"; readonly origine: "studio05" | "studio06"; readonly decision: DecisionK5 };

type DroitsK5 = Pick<AutoriteHandoffK5, "etape" | "droitsHandoff" | "droitsK5"> & {
  readonly famille: "k5";
  readonly contexte: ContexteHandoffK5;
};
type DroitsStudio<O extends "studio05" | "studio06"> = {
  readonly famille: "k5";
  readonly origine: O;
  readonly contexte: PorteeK5;
  /** Compte pour lequel les relectures « destinataire » ont été résolues. */
  readonly lecteur: string;
  readonly droitsK5: DroitsReferencesContrat<ReferenceK5> | null;
};
export type DroitsPortfolio = { readonly famille: "k4"; readonly references: DroitsReferencesContrat<ReferenceK4> | null } | DroitsK5
  | DroitsStudio05 | DroitsStudio06;
type DroitsStudio05 = DroitsStudio<"studio05">;
type DroitsStudio06 = DroitsStudio<"studio06">;

/** Chaque lecture est résolue par l'autorité dans la transaction du dossier. */
export interface AutoritePortfolio {
  readonly familles: readonly FamillePortfolio[];
  identifiants(tx: Tx, contexte: ContextePortfolio): Promise<readonly IdentitePortfolio[]>;
  decision(tx: Tx, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<DecisionPortfolio | null>;
  droits(tx: Tx, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<DroitsPortfolio | null>;
  source(tx: Tx, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<SourcePortfolio | null>;
}

/**
 * Aucune autorité de production ne rattache les remises Studio (manifestes `studio.parcours-handoff/1`) aux décisions
 * et destinataires. Les autorités de production de Studio 05 (`autoritePortfolioStudio05`, ASP-L14d) et de Studio 06
 * (`autoritePortfolioStudio06`, L08c) sont montées ensemble sur la route Portfolio (`composerAutoritesPortfolio`, ASP-L14e).
 */
export const autoritePortfolioNonQualifiee: AutoritePortfolio | null = null;

/** Une autorité et les identités qu'elle seule résout (ASP-L14e). */
export interface PartAutoritePortfolio {
  readonly autorite: AutoritePortfolio;
  readonly possede: (id: IdentitePortfolio) => boolean;
}

/** Décisions K5 de Studio 05 : identifiants préfixés `s05-<id>`. */
export const possedeStudio05 = (id: IdentitePortfolio) => id.famille === "k5" && idDecisionK5Studio05(id.decision) !== null;
/** Décisions K5 de Studio 06 : identifiants numériques nus (ECO-L08b-3). */
export const possedeStudio06 = (id: IdentitePortfolio) => id.famille === "k5" && /^[1-9]\d{0,17}$/.test(id.decision);

/**
 * ASP-L14e : autorité composite de production (Studio 05 et Studio 06 pour la famille K5). Chaque identité est résolue
 * par la seule part qui la possède et sert sa famille ; une identité revendiquée par deux parts, ou par aucune, n'est
 * pas qualifiée (`null`), jamais attribuée au hasard. Les identifiants sont ceux que chaque part liste et possède,
 * lus l'un après l'autre dans la transaction du dossier. Montage, à l'intégration des deux piles :
 *   creerPortfolioRouter(composerAutoritesPortfolio([
 *     { autorite: autoritePortfolioStudio05, possede: possedeStudio05 },
 *     { autorite: autoritePortfolioStudio06, possede: possedeStudio06 },
 *   ]))
 */
export function composerAutoritesPortfolio(parts: readonly PartAutoritePortfolio[]): AutoritePortfolio {
  const partDe = (id: IdentitePortfolio): AutoritePortfolio | null => {
    const candidates = parts.filter((p) => p.autorite.familles.includes(id.famille) && p.possede(id));
    return candidates.length === 1 ? candidates[0]!.autorite : null;
  };
  return {
    familles: [...new Set(parts.flatMap((p) => p.autorite.familles))],
    async identifiants(tx, c) {
      const ids: IdentitePortfolio[] = [];
      for (const p of parts) for (const id of await p.autorite.identifiants(tx, c)) if (partDe(id) === p.autorite) ids.push(id);
      return ids;
    },
    async decision(tx, c, id) { return (await partDe(id)?.decision(tx, c, id)) ?? null; },
    async droits(tx, c, id) { return (await partDe(id)?.droits(tx, c, id)) ?? null; },
    async source(tx, c, id) { return (await partDe(id)?.source(tx, c, id)) ?? null; },
  };
}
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

/**
 * Réception d'une publication Studio 05 (ASP-L14d) : le contenu K5 est relu sous la décision approuvée et les deux
 * droits, puis `memePublicationSite` vérifie qu'il désigne exactement la publication figée. Rien n'est recalculé. Le
 * titre est le nom de l'étude, ou sa question si elle n'a pas de nom ; sans l'un ni l'autre, rien n'est reçu.
 */
function qualifierStudio05(source: SourceStudio05, decision: DecisionK5, droits: DroitsStudio05): ElementPortfolio | null {
  const lu = lireContenuK5(source.contenu, droits.contexte, decision, droits.droitsK5);
  if (!lu.ok) return null;
  const contenu = lu.contenu;
  const reference = referenceK5PublicationSite(source.publication, source.publicationId);
  if (!reference || !memePublicationSite(source.publication, source.publicationId, contenu)) return null;
  const cle = cleEtudeStudio(reference);
  if (!contenu.etudes.every((e) => cleEtudeStudio(e.ref) === cle && e.empreinte === source.publication.empreinte)) return null;
  const { nom, question } = source.publication.rapport.cadre;
  const titre = nom.trim() ? nom : question;
  if (!texteContrat(titre, 500)) return null;
  // Visa du 22.12.2026 : un lecteur autre que l'auteur lit « un diagramme réservé à l'auteur », sans titre ni
  // identifiant. Zone d'étude (`lectureZoneSite`) : nom et surface figés pour qui peut exporter, et forme si l'auteur la montre (E90).
  const cites = diagrammesCitesSite(source.publication.rapport.recit);
  const auteur = source.auteur !== undefined && source.auteur === droits.lecteur;
  const diagrammes: DiagrammePortfolio[] = auteur
    ? cites : cites.map(() => ({ reserve: "auteur" as const }));
  const lecture = lectureZoneSite(source.publication.rapport, { auteur, exporte: source.exporte === true });
  const zone = lecture === "auteur" || lecture === "montree" ? source.publication.rapport.zoneEtude : undefined;
  const element = elementStudio(source, contenu, reference, titre, diagrammes, zone ? { nom: zone.nom, surfaceM2: zone.surfaceM2, ...(source.forme ? { contourMontre: source.forme } : {}) } : undefined);
  return lecture === "non-montree" ? { ...element, zoneNonMontree: true } : element;
}

/**
 * Réception d'une publication Studio 06 : le contenu K5 est relu sous la décision approuvée et les deux droits,
 * puis `memePublication` vérifie qu'il désigne exactement la publication figée. Aucun montant, aucun recalcul (A19).
 */
function qualifierStudio06(source: SourceStudio06, decision: DecisionK5, droits: DroitsStudio06): ElementPortfolio | null {
  const lu = lireContenuK5(source.contenu, droits.contexte, decision, droits.droitsK5);
  if (!lu.ok) return null;
  const contenu = lu.contenu;
  const reference = referenceK5Publication(source.publication, source.publicationId);
  if (!reference || !memePublication(source.publication, source.publicationId, contenu)) return null;
  const cle = cleEtudeStudio(reference);
  if (!contenu.etudes.every((e) => cleEtudeStudio(e.ref) === cle && e.empreinte === source.publication.empreinte)) return null;
  const titre = source.publication.rapport.question;
  if (!texteContrat(titre, 500)) return null;
  return elementStudio(source, contenu, reference, titre);
}

/** Élément reçu d'une publication figée de Studio 05 ou 06 : empreinte de la publication et des conclusions relues. */
function elementStudio(source: SourceStudio05 | SourceStudio06, contenu: ContenuK5, reference: { readonly revision: string }, titre: string,
  diagrammes: readonly DiagrammePortfolio[] = [], zoneEtude?: ElementPortfolio["zoneEtude"]): ElementPortfolio {
  const conclusions = [...contenu.conclusions].sort((a, b) => ordre(a.id, b.id));
  const sha256 = empreintePortfolio([
    source.publication.format, source.publicationId, source.publication.etude, source.publication.etudeRevision,
    source.publication.empreinte, contenu.dossier, contenu.projetStudio, contenu.decision, titre,
    lignes(contenu.etudes.map(identiteEtude)),
    lignes(conclusions.map((c) => [c.id, cleEtudeStudio(c.source), c.texte, c.empreinte])),
  ]);
  // Studio 05 et Studio 06 n'ont pas d'adresse native épinglée sur une publication : aucun lien n'est fabriqué.
  return {
    ref: { famille: "k5", decision: contenu.decision, sha256 },
    titre, revision: reference.revision, chemin: null, conclusions: conclusions.map((c) => c.texte),
    // GDE-L12c-r1 : les diagrammes cités n'entrent pas dans l'empreinte de l'élément ; l'empreinte de la publication
    // figée les couvre déjà (récit compris), et un élément enregistré avant L12c garde ainsi la sienne.
    ...(diagrammes.length ? { diagrammes: diagrammes.map((d) => ("reserve" in d ? { reserve: d.reserve }
      : { id: d.id, zoneId: d.zoneId, revision: d.revision, zoneRevision: d.zoneRevision })) } : {}),
    // Zone d'étude (22.12.2026) : hors empreinte de l'élément, comme les diagrammes ; celle de la publication la couvre.
    ...(zoneEtude ? { zoneEtude } : {}),
  };
}

export async function qualifierElementPortfolio(tx: Tx, autorite: AutoritePortfolio, contexte: ContextePortfolio, id: IdentitePortfolio): Promise<ElementPortfolio | null> {
  if (!texteContrat(contexte.dossier) || contexte.dossier !== contexte.projetStudio || !texteContrat(contexte.utilisateur) ||
      !autorite.familles.includes(id.famille)) return null;

  const approbation = await autorite.decision(tx, contexte, id);
  if (approbation?.famille !== id.famille) return null;
  const decision = approbation.famille === "k4" ? approbation.decision
    : "origine" in approbation ? approbation.decision : approbation.decision.decision;
  if (decision.id !== id.decision || decision.etat !== "approuvee") return null;
  const droits = await autorite.droits(tx, contexte, id);
  if (droits?.famille !== id.famille) return null;
  if (droits.famille === "k5" && (droits.contexte.dossier !== contexte.dossier || droits.contexte.projetStudio !== contexte.projetStudio ||
      ("origine" in droits ? droits.lecteur : droits.contexte.destinataireId) !== contexte.utilisateur)) return null;
  const source = await autorite.source(tx, contexte, id);
  if (source?.famille === "k4" && approbation.famille === "k4" && droits.famille === "k4") {
    return qualifierK4(source, approbation.decision, droits.references, contexte.dossier);
  }
  if (source?.famille === "k5" && "origine" in source && approbation.famille === "k5" && "origine" in approbation
      && droits.famille === "k5" && "origine" in droits) {
    return source.origine === "studio05" && droits.origine === "studio05"
      ? qualifierStudio05(source, approbation.decision, droits)
      : source.origine === "studio06" && droits.origine === "studio06"
        ? qualifierStudio06(source, approbation.decision, droits) : null;
  }
  if (source?.famille === "k5" && !("origine" in source) && approbation.famille === "k5" && !("origine" in approbation)
      && droits.famille === "k5" && !("origine" in droits)) {
    return qualifierK5(source, approbation.decision, droits);
  }
  return null;
}
