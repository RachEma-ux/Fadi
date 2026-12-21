import { lireContenuK5, type ContenuK5, type DecisionK5, type PorteeK5, type ReferenceK5 } from "./contrat-etudes-studio-k5.js";
import { referencesReluesAvecDroits, type DroitsReferencesContrat } from "./droits-contrat.js";
import type { ParcoursStepDefinition } from "./parcours.js";
import { entierContrat, texteContrat } from "./reference-modele.js";
import { HandoffEtudeSchema, type HandoffEtude, type RevisionEtude, type TransfertPrive } from "./studio-etude.js";
import { empreinteContratValide, memeJeuApprouve } from "./validation-contrat.js";

type UsageRemise = TransfertPrive["usage"];
type ReferencesManifeste = Readonly<Pick<HandoffEtude, "preuves" | "artefacts" | "permissions">>;

export interface ContexteHandoffK5 extends PorteeK5 {
  readonly auteurId: string;
  readonly destinataireId: string;
  readonly espaceSource: string;
  readonly requeteId: string;
  readonly usage: UsageRemise;
  readonly etape: number;
}

export type ReferenceHandoffK5 =
  | { readonly nature: "publication" | "preuve" | "permission"; readonly ref: RevisionEtude }
  | { readonly nature: "artefact"; readonly ref: RevisionEtude; readonly sha256: string };

/** Instantané de la publication native, relu sans régénérer son contenu. */
export interface PublicationHandoffK5 extends ReferencesManifeste {
  readonly publication: RevisionEtude;
  readonly projetStudio: string;
  readonly espaceSource: string;
  readonly auteurId: string;
  readonly workStatus: string;
  readonly diffusionStatus: string;
  readonly empreinteManifeste: string;
  readonly empreinteManifesteApprouvee: string | null;
  readonly contenu: unknown;
}

/** Décision K5 relue séparément du manifeste de Studio. */
export interface DecisionHandoffK5 {
  readonly publication: RevisionEtude;
  readonly empreinteManifeste: string;
  readonly auteurId: string;
  readonly destinataireId: string;
  readonly usage: UsageRemise;
  readonly etape: number;
  readonly decision: DecisionK5;
}

/** Le serveur fournit ces relectures à partir de la session et de la portée courantes. */
export interface AutoriteHandoffK5 {
  readonly etape: (numero: number) => Pick<ParcoursStepDefinition, "number"> | null;
  readonly publication: (ref: Readonly<RevisionEtude>) => PublicationHandoffK5 | null;
  readonly decision: (ref: Readonly<RevisionEtude>) => DecisionHandoffK5 | null;
  readonly droitsHandoff: DroitsReferencesContrat<ReferenceHandoffK5> | null;
  readonly droitsK5: DroitsReferencesContrat<ReferenceK5> | null;
}

type RefusHandoffK5 = "remise-invalide" | "portee-interdite" | "recu-inattendu" | "autorite-non-qualifiee"
  | "publication-divergente" | "decision-divergente" | "contenu-non-valide";

export type LectureHandoffK5 =
  | { readonly ok: true; readonly handoff: HandoffEtude; readonly contenu: ContenuK5; readonly etape: number; readonly empreinteManifeste: string }
  | { readonly ok: false; readonly erreur: RefusHandoffK5 };

const refus = (erreur: RefusHandoffK5): LectureHandoffK5 => ({ ok: false, erreur });
const memeRevision = (a: RevisionEtude, b: RevisionEtude): boolean => a.id === b.id && a.revision === b.revision;
const cleIdentite = (x: ReferenceHandoffK5): string => JSON.stringify([x.nature, x.ref.id, x.ref.revision]);
const cleReference = (x: ReferenceHandoffK5): string => x.nature === "artefact"
  ? JSON.stringify([cleIdentite(x), x.sha256]) : cleIdentite(x);

function referencesManifeste(handoff: ReferencesManifeste): ReferenceHandoffK5[] {
  return [
    ...handoff.preuves.map((ref) => ({ nature: "preuve" as const, ref })),
    ...handoff.artefacts.map(({ fichier: ref, sha256 }) => ({ nature: "artefact" as const, ref, sha256 })),
    ...handoff.permissions.map((ref) => ({ nature: "permission" as const, ref })),
  ];
}

function identitesTransportValides(handoff: HandoffEtude): boolean {
  const { publication, transfert } = handoff;
  const references = [publication, transfert.ressource, ...referencesManifeste(handoff).map(({ ref }) => ref)];
  return [transfert.requeteId, transfert.espaceSource, transfert.destinataireId].every((valeur) => texteContrat(valeur))
    && references.every(({ id, revision }) => texteContrat(id) && texteContrat(revision));
}

/** Qualifie une demande entrante. Seul le service Parcours peut ensuite émettre un reçu. */
export function lireHandoffK5(entree: unknown, contexte: ContexteHandoffK5, autorite: AutoriteHandoffK5 | null): LectureHandoffK5 {
  const parse = HandoffEtudeSchema.safeParse(entree);
  if (!parse.success) return refus("remise-invalide");
  const handoff = parse.data;
  if (handoff.recu !== null) return refus("recu-inattendu");
  // Le schéma de transport contrôle les types et normalise les chaînes. Vérifier les identités avant cette normalisation.
  if (!identitesTransportValides(entree as HandoffEtude)) return refus("remise-invalide");
  const { publication, transfert } = handoff;
  if (!texteContrat(contexte.dossier) || contexte.dossier !== contexte.projetStudio || !texteContrat(contexte.auteurId)
    || transfert.espaceSource !== contexte.espaceSource
    || transfert.requeteId !== contexte.requeteId || transfert.destinataireId !== contexte.destinataireId
    || transfert.usage !== contexte.usage || !memeRevision(publication, transfert.ressource)) return refus("portee-interdite");
  if (!autorite) return refus("autorite-non-qualifiee");
  if (!entierContrat(contexte.etape) || contexte.etape === 0 || autorite.etape(contexte.etape)?.number !== contexte.etape) {
    return refus("portee-interdite");
  }

  const references = referencesManifeste(handoff);
  if (new Set(references.map(cleIdentite)).size !== references.length) return refus("remise-invalide");
  if (!referencesReluesAvecDroits([{ nature: "publication", ref: publication }, ...references], autorite.droitsHandoff, cleReference)) {
    return refus("portee-interdite");
  }
  const source = autorite.publication(structuredClone(publication));
  if (!source || !memeRevision(source.publication, publication) || source.projetStudio !== contexte.projetStudio
    || source.espaceSource !== contexte.espaceSource || source.auteurId !== contexte.auteurId
    || source.workStatus !== "approuve" || source.diffusionStatus !== "diffuse"
    || !empreinteContratValide(source.empreinteManifeste) || source.empreinteManifesteApprouvee !== source.empreinteManifeste
    || !memeJeuApprouve(references, referencesManifeste(source), cleReference)) return refus("publication-divergente");

  const decision = autorite.decision(structuredClone(publication));
  if (!decision || !memeRevision(decision.publication, publication) || decision.empreinteManifeste !== source.empreinteManifeste
    || decision.auteurId !== contexte.auteurId || decision.destinataireId !== contexte.destinataireId
    || decision.usage !== contexte.usage || decision.etape !== contexte.etape) return refus("decision-divergente");
  const lu = lireContenuK5(source.contenu, contexte, decision.decision, autorite.droitsK5);
  return lu.ok
    ? { ok: true, handoff, contenu: lu.contenu, etape: contexte.etape, empreinteManifeste: source.empreinteManifeste }
    : refus("contenu-non-valide");
}
