import { isDeepStrictEqual } from "node:util";
import {
  ComparaisonEvalueeSchema,
  evaluerComparaison,
  IntentionComparaisonSchema,
  PreuvesComparaisonSchema,
  type ComparaisonEvaluee,
  type ConfigurationStudio05,
  type IntentionComparaison,
  type PreuveContrainteComparaison,
  type PreuvesComparaison,
  type RevisionEtude,
} from "@parcours/domain-model";
import type { Usage } from "@parcours/geodata-model";
import { z } from "zod";
import type { Executeur } from "./geodata/acces.js";

type PreuveVariante = PreuvesComparaison[number];
type PreuveQualifiee = Extract<PreuveVariante, { etat: "qualifiee" }>;
type UsagePreuve = Extract<Usage, "consultation" | "calcul" | "stockage" | "export">;

export interface ContexteComparaisonStudio05 {
  etudeId: string;
  revision: number;
  configuration: ConfigurationStudio05;
  sources: readonly RevisionEtude[];
}

export interface AutoriteComparaisonStudio05 {
  /** Capture uniquement des preuves natives autorisées, dans la transaction qui scelle la révision. */
  capturer(
    ex: Executeur, utilisateur: string, contexte: ContexteComparaisonStudio05, intention: IntentionComparaison,
  ): Promise<PreuvesComparaison>;
  /** Vérifie la définition, les résultats et leurs références exactes, selon les usages demandés. */
  autoriser(
    ex: Executeur, utilisateur: string, preuve: PreuveQualifiee, usages: readonly UsagePreuve[],
  ): Promise<boolean>;
}

const memeRevision = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;
type CritereDeclare = IntentionComparaison["criteres"][number];
type CritereLu = ComparaisonEvaluee["variantes"][number]["criteres"][number];

/** Un critère /2 sans définition publiée ne correspond qu'à une ligne sans définition. */
function memeCritere(critere: CritereDeclare, ligne: CritereLu): boolean {
  const attendue = critere.definition;
  const lue = "definition" in ligne ? ligne.definition : undefined;
  return critere.id === ligne.critereId
    && (attendue === undefined || lue === undefined ? attendue === lue : memeRevision(attendue, lue));
}
const memeVariante = (a: IntentionComparaison["variantes"][number], b: IntentionComparaison["variantes"][number]) =>
  memeRevision(a.scenario, b.scenario) && memeRevision(a.definition, b.definition);

function preuvesDansIntention(intention: IntentionComparaison, preuves: PreuvesComparaison): boolean {
  return preuves.every(preuve => intention.variantes.some(variante => memeVariante(variante, preuve))
    && (preuve.etat !== "qualifiee" || (
      preuve.criteres.every(ligne => intention.criteres.some(critere => critere.id === ligne.critereId
        && critere.definition !== undefined && memeRevision(critere.definition, ligne.definition)))
      && preuve.contraintes.every(ligne => intention.contraintes.some(contrainte =>
        contrainte.id === ligne.contrainteId && memeRevision(contrainte.definition, ligne.definition) && avisDeclare(contrainte, ligne)))
    )));
}

/** Le serveur signe un avis déclaré ; il n'en ajoute et n'en change aucun. */
function avisDeclare({ controle }: IntentionComparaison["contraintes"][number], ligne: PreuveContrainteComparaison): boolean {
  if (!("avis" in ligne) || !ligne.avis) return true;
  const { scenario, definition, avis, motif } = ligne.avis;
  return controle.type === "clause" && controle.avis.some(declare => isDeepStrictEqual(declare, { scenario, definition, avis, motif }));
}

function memesEntrees<A, B>(attendues: readonly A[], recues: readonly B[], correspond: (a: A, b: B) => boolean): boolean {
  return attendues.length === recues.length && attendues.every(a => recues.filter(b => correspond(a, b)).length === 1);
}

function sortiesDansIntention(intention: IntentionComparaison, evaluation: ComparaisonEvaluee): boolean {
  const { sensibilite } = evaluation;
  return memesEntrees(intention.variantes, evaluation.variantes, memeVariante)
    && evaluation.variantes.every(variante =>
      memesEntrees<CritereDeclare, CritereLu>(intention.criteres, variante.criteres, memeCritere)
      && memesEntrees(intention.contraintes, variante.contraintes, (contrainte, ligne) =>
        contrainte.id === ligne.contrainteId && memeRevision(contrainte.definition, ligne.definition)))
    && memesEntrees(intention.profils, evaluation.profils, (a, b) => a.id === b.id)
    && evaluation.profils.every(profil => sortiesDuProfil(intention, evaluation, profil))
    && (sensibilite.etat === "non_evaluee" || (
      memesEntrees(intention.profils, sensibilite.profils, (a, b) => a.id === b)
      && sensibilite.paires.every(paire => paire.scenarios.every(scenario =>
        intention.variantes.some(variante => memeRevision(variante.scenario, scenario)))
        && paire.contributions.every(({ critereId }) => intention.criteres.some(critere => critere.id === critereId)))
    ));
}

function sortiesDuProfil(
  intention: IntentionComparaison, evaluation: ComparaisonEvaluee, profil: ComparaisonEvaluee["profils"][number],
): boolean {
  return memesEntrees(intention.variantes, profil.scores, (a, b) => memeRevision(a.scenario, b.scenario))
    && profil.scores.every(score => score.etat === "non_evaluee" || (
      evaluation.variantes.some(variante => variante.etat === "admissible" && memeRevision(variante.scenario, score.scenario))
      && score.contributions.every(({ critereId }) => intention.criteres.some(critere => critere.id === critereId))
    ))
    && profil.classement.every(({ scenarios }) => scenarios.every(scenario =>
      profil.scores.some(score => score.etat === "evaluee" && memeRevision(score.scenario, scenario))));
}

function detailsIssusDesPreuves(evaluation: ComparaisonEvaluee, preuves: PreuvesComparaison): boolean {
  return evaluation.variantes.every(variante => {
    const capture = preuves.find(preuve => preuve.etat === "qualifiee" && memeVariante(variante, preuve));
    const preuve = capture?.etat === "qualifiee" ? capture : undefined;
    return (variante.titre === undefined || variante.titre === preuve?.titre)
      && variante.criteres.every(ligne => {
        if (!("preuve" in ligne)) return true;
        const source = preuve?.criteres.find(critere => critere.critereId === ligne.critereId);
        return source?.etat === "qualifiee" && ligne.valeur === source.valeur && ligne.unite === source.unite
          && ligne.precision === source.precision
          && isDeepStrictEqual(ligne.preuve, source.preuve) && isDeepStrictEqual(ligne.base, source.base);
      })
      && variante.contraintes.every(ligne => {
        const source = preuve?.contraintes.find(contrainte => contrainte.contrainteId === ligne.contrainteId);
        const avisDe = (partie: object | undefined) => partie && "avis" in partie ? partie.avis : undefined;
        if (avisDe(ligne) !== undefined && !isDeepStrictEqual(avisDe(ligne), avisDe(source))) return false;
        if (!("preuve" in ligne)) return true;
        return source !== undefined && source.etat !== "non_evaluee" && isDeepStrictEqual(ligne.preuve, source.preuve)
          && isDeepStrictEqual(ligne.portee, source.portee) && (!("valeur" in ligne) || (
            source.etat === "mesuree" && ligne.valeur === source.valeur && ligne.unite === source.unite
              && ligne.precision === source.precision && ligne.exacte === source.exacte
          ));
      });
  });
}

export const SceauComparaisonStudio05Schema = z.strictObject({
  format: z.literal("studio.comparison-seal/1"),
  intention: IntentionComparaisonSchema,
  preuves: PreuvesComparaisonSchema,
  evaluation: ComparaisonEvalueeSchema,
}).refine(({ intention, preuves }) => preuvesDansIntention(intention, preuves), { path: ["preuves"] })
  .refine(({ intention, preuves, evaluation }) =>
    sortiesDansIntention(intention, evaluation) && detailsIssusDesPreuves(evaluation, preuves), { path: ["evaluation"] });

export type SceauComparaisonStudio05 = z.infer<typeof SceauComparaisonStudio05Schema>;
type ComparaisonOccultee = { etat: "non_evaluee"; motif: "droit_indisponible" };
export type ComparaisonStudio05Lue = SceauComparaisonStudio05 | ComparaisonOccultee;

const occultation = (): ComparaisonOccultee => ({ etat: "non_evaluee", motif: "droit_indisponible" });

/** À appeler seulement pour une nouvelle révision, après les vérifications L03. */
export async function scellerComparaisonStudio05(
  ex: Executeur, utilisateur: string, contexte: ContexteComparaisonStudio05, intention: IntentionComparaison,
  autorite?: AutoriteComparaisonStudio05,
): Promise<SceauComparaisonStudio05> {
  const saisie = IntentionComparaisonSchema.parse(intention);
  // Sans autorité raccordée, aucune preuve : les variantes restent « non évaluées ».
  const capture = autorite ? PreuvesComparaisonSchema.parse(await autorite.capturer(ex, utilisateur, contexte, saisie)) : [];
  if (!preuvesDansIntention(saisie, capture)) throw new Error("Preuves hors intention de comparaison Studio 05.");
  const preuves: PreuvesComparaison = [];
  for (const preuve of capture) {
    if (preuve.etat === "qualifiee" && !await autorite?.autoriser(ex, utilisateur, preuve, ["consultation", "calcul", "stockage"])) {
      preuves.push({ scenario: preuve.scenario, definition: preuve.definition, etat: "non_evaluee", motif: "droit_indisponible" });
    } else {
      preuves.push(preuve);
    }
  }
  return SceauComparaisonStudio05Schema.parse({
    format: "studio.comparison-seal/1", intention: saisie, preuves, evaluation: evaluerComparaison(saisie, preuves),
  });
}

function droitIndisponible(preuve: PreuveVariante): boolean {
  const refusee = (partie: { etat: string; motif?: string }) =>
    partie.etat === "non_evaluee" && partie.motif === "droit_indisponible";
  return preuve.etat === "qualifiee"
    ? preuve.criteres.some(refusee) || preuve.contraintes.some(refusee)
    : refusee(preuve);
}

/** Relit les données figées et réévalue uniquement les droits, jamais le producteur ni les scores. */
export async function relireComparaisonStudio05(
  ex: Executeur, utilisateur: string, valeurStockee: unknown, usage: "consultation" | "export",
  autorite?: AutoriteComparaisonStudio05,
): Promise<ComparaisonStudio05Lue> {
  const sceau = SceauComparaisonStudio05Schema.parse(valeurStockee);
  const usages: UsagePreuve[] = ["consultation", "calcul"];
  if (usage === "export") usages.push("export");
  for (const preuve of sceau.preuves) {
    if (droitIndisponible(preuve) ||
        (preuve.etat === "qualifiee" && !await autorite?.autoriser(ex, utilisateur, preuve, usages))) return occultation();
  }
  return sceau;
}
