import { useLayoutEffect, useState } from "react";
import { ComparaisonEvalueeSchema, IntentionComparaisonSchema, PreuvesComparaisonSchema, type RevisionEtude } from "@parcours/domain-model";
import { z } from "zod";
import { apiRequest } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const sceau = z.strictObject({
  format: z.literal("studio.comparison-seal/1"),
  intention: IntentionComparaisonSchema,
  preuves: PreuvesComparaisonSchema,
  evaluation: ComparaisonEvalueeSchema,
});
const occultee = z.strictObject({ etat: z.literal("non_evaluee"), motif: z.literal("droit_indisponible") });
const comparaisonLue = z.union([sceau, occultee]).optional();
const motifContexte = z.enum(["zone_modifiee", "zone_indisponible", "site_modifie"]);
const cible = z.object({ id: z.string().regex(/^[1-9]\d{0,17}$/), revision: z.int().positive().max(2147483647) });
const reponseRevision = cible.extend({ comparaison: z.unknown().optional(), contexteIndisponible: z.boolean().optional(),
  motifContexte: motifContexte.optional().catch(undefined), reglementsRemplaces: z.array(z.string()).optional() });
const API_ETUDES = "/studio05/api/studies";

export type SceauComparaisonClient = z.infer<typeof sceau>;
export type ComparaisonServeur = NonNullable<z.infer<typeof comparaisonLue>>;
export type CibleComparaison = z.infer<typeof cible>;
export type EtatLectureComparaison =
  | { etat: "absente" }
  | { etat: "chargement" }
  | { etat: "erreur" }
  /** `reglementsRemplaces` : contraintes dont le règlement a une version plus récente que celle du sceau. */
  | { etat: "scellee"; sceau: SceauComparaisonClient; reglementsRemplaces: readonly string[] }
  | { etat: "occultee"; motif: "droit_indisponible" | MotifContexte };
/** Ce qui a changé dans le contexte de la révision, quand le serveur le sait. */
export type MotifContexte = z.infer<typeof motifContexte>;

const memeReference = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;
type VarianteDeclaree = SceauComparaisonClient["intention"]["variantes"][number];
const memeVariante = (a: VarianteDeclaree, b: VarianteDeclaree) =>
  memeReference(a.scenario, b.scenario) && memeReference(a.definition, b.definition);

function sortiesAssocieesAuxPreuves({ intention, preuves, evaluation }: SceauComparaisonClient): boolean {
  const qualifiees = preuves.filter(preuve => preuve.etat === "qualifiee")
    .filter(preuve => intention.variantes.some(variante => memeVariante(variante, preuve)));
  const scenarioQualifie = (scenario: RevisionEtude) => qualifiees.some(preuve =>
    memeReference(preuve.scenario, scenario) && evaluation.variantes.some(variante => memeVariante(variante, preuve)));
  return evaluation.variantes.every(variante => variante.titre === undefined || qualifiees.some(preuve =>
    memeVariante(variante, preuve) && variante.titre === preuve.titre))
    && evaluation.profils.every(profil =>
      profil.scores.every(score => score.etat === "non_evaluee" || scenarioQualifie(score.scenario))
      && profil.classement.every(rang => rang.scenarios.every(scenarioQualifie)))
    && (evaluation.sensibilite.etat === "non_evaluee"
      || evaluation.sensibilite.paires.every(paire => paire.scenarios.every(scenarioQualifie)));
}

/** L'absence de projection caractérise aussi une révision créée avant ASP-L12. */
export function lireComparaisonServeur(valeur: unknown, contexteIndisponible = false): ComparaisonServeur | undefined {
  const comparaison = comparaisonLue.parse(valeur);
  if (comparaison === undefined) return undefined;
  if (contexteIndisponible) return { etat: "non_evaluee", motif: "droit_indisponible" };
  if ("format" in comparaison && !sortiesAssocieesAuxPreuves(comparaison)) {
    throw new TypeError("studio05_comparaison_provenance_incoherente");
  }
  return comparaison;
}

/** Une relecture ne vise jamais la tête implicite d'une étude. */
export async function lireComparaisonRevision(revisionLiee: CibleComparaison, signal: AbortSignal): Promise<EtatLectureComparaison> {
  signal.throwIfAborted();
  const { id, revision } = cible.parse(revisionLiee);
  const url = API_ETUDES + "/" + encodeURIComponent(id) + "/versions/" + revision;
  const valeur = await apiRequest<unknown>(url, { cache: "no-store", signal });
  signal.throwIfAborted();
  const reponse = reponseRevision.parse(valeur);
  if (reponse.id !== id || reponse.revision !== revision) throw new TypeError("studio05_revision_incompatible");

  const comparaison = lireComparaisonServeur(reponse.comparaison, reponse.contexteIndisponible);
  if (comparaison === undefined) return { etat: "absente" };
  if ("format" in comparaison) return { etat: "scellee", sceau: comparaison, reglementsRemplaces: reponse.reglementsRemplaces ?? [] };
  return { etat: "occultee", motif: (reponse.contexteIndisponible && reponse.motifContexte) || comparaison.motif };
}

export function useComparaisonRevision(revisionLiee: CibleComparaison | null, visible: boolean): EtatLectureComparaison {
  const compte = useAuth().user?.id;
  const id = revisionLiee?.id;
  const revision = revisionLiee?.revision;
  const [lecture, setLecture] = useState<{ compte: string; cible: CibleComparaison; resultat: EtatLectureComparaison } | null>(null);

  useLayoutEffect(() => {
    setLecture(null);
    if (!visible || compte === undefined || id === undefined || revision === undefined) return;
    const controleur = new AbortController();
    const cible = { id, revision };
    void lireComparaisonRevision(cible, controleur.signal).then(resultat => {
      if (!controleur.signal.aborted) setLecture({ compte, cible, resultat });
    }, () => {
      if (!controleur.signal.aborted) setLecture({ compte, cible, resultat: { etat: "erreur" } });
    });
    return () => controleur.abort();
  }, [compte, id, revision, visible]);

  if (!visible || compte === undefined || id === undefined || revision === undefined) return { etat: "absente" };
  return lecture?.compte === compte && lecture.cible.id === id && lecture.cible.revision === revision
    ? lecture.resultat : { etat: "chargement" };
}
