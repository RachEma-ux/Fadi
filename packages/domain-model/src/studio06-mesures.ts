/**
 * QA-29 : reprendre dans un poste de Studio 06 une mesure reçue de Studio 05. Pur, rien n'est converti ni deviné.
 *
 * La quantité entre « calculée », avec la méthode de la mesure, et le poste garde son origine exacte. Une mesure non
 * évaluée ne se reprend pas ; un forfait n'a pas de quantité ; une unité différente est refusée. Une nouvelle révision
 * de l'étude de site ne change rien : elle donne des propositions, adoptées poste par poste.
 */
import type { PosteEconomique, ScenarioEconomique } from "./studio06-etude.js";
import type { ValeurEconomique } from "./studio06-valeur.js";
import { memeUnite } from "./studio06-unites.js";
import type { GrandeurEnvoyee, LienMesure, ResultatPublie } from "./studio05-envoi.js";

export type RefusMesure = "poste-inconnu" | "poste-forfaitaire" | "mesure-inconnue" | "mesure-non-evaluee" | "unite-differente";

/** Quantité d'une mesure reçue, ou `null` si la mesure ou la grandeur n'y est pas, ou n'est pas évaluée. */
export function quantiteRecue(r: ResultatPublie, cle: string, grandeur: GrandeurEnvoyee):
  { quantite: Extract<ValeurEconomique, { etat: "calculee" }>; lien: LienMesure } | null {
  const m = r.mesures.find((x) => x.cle === cle);
  const v = m?.valeurs?.find((x) => x.grandeur === grandeur);
  if (!m?.methode || !v) return null;
  return {
    quantite: { etat: "calculee", valeur: v.valeur, unite: v.unite, methode: `studio05.${m.methode.id}/${m.methode.revision}` },
    lien: { origine: "studio05.publication", publication: { ...r.publication }, mesure: { cle: m.cle, rang: m.rang }, grandeur },
  };
}

/** Unité que le poste attend : celle de son prix, sinon celle de sa quantité ; `null` s'il n'en a aucune. */
export function uniteAttendue(p: PosteEconomique): string | null {
  if (p.valorisation.mode !== "unitaire") return null;
  const { prixUnitaire: prix, quantite } = p.valorisation;
  if ("unite" in prix) return prix.unite.split("/")[1] ?? "";
  return "unite" in quantite ? quantite.unite : null;
}

/** Le poste peut-il recevoir cette unité ? Refus motivé, sinon `null`. */
export function refusPourPoste(p: PosteEconomique | undefined, unite: string): RefusMesure | null {
  if (!p) return "poste-inconnu";
  if (p.valorisation.mode !== "unitaire") return "poste-forfaitaire";
  const attendue = uniteAttendue(p);
  return attendue !== null && !memeUnite(attendue, unite) ? "unite-differente" : null;
}

/** Reprise explicite d'une grandeur dans un poste : nouvelle révision du scénario, prix inchangé. */
export function reprendreMesure(s: ScenarioEconomique, poste: string, r: ResultatPublie, cle: string, grandeur: GrandeurEnvoyee):
  { ok: true; scenario: ScenarioEconomique } | { ok: false; refus: RefusMesure } {
  if (!r.mesures.some((m) => m.cle === cle)) return { ok: false, refus: "mesure-inconnue" };
  const lue = quantiteRecue(r, cle, grandeur);
  if (!lue) return { ok: false, refus: "mesure-non-evaluee" };
  const refus = refusPourPoste(s.postes.find((p) => p.id === poste), lue.quantite.unite);
  if (refus) return { ok: false, refus };
  return { ok: true, scenario: structuredClone({
    ...s, revision: s.revision + 1,
    postes: s.postes.map((p) => p.id !== poste || p.valorisation.mode !== "unitaire" ? p
      : { ...p, mesure: lue.lien, valorisation: { ...p.valorisation, quantite: lue.quantite } }),
  }) };
}

/** Publication reçue, relue par le serveur ; `resultat` est `null` quand elle ne se relit plus. */
export interface PublicationRecue {
  readonly publication: { readonly etude: string; readonly id: string };
  readonly resultat: ResultatPublie | null;
  /** L'étude de site est archivée : la seule raison qui ne tient pas à un droit. */
  readonly archivee?: boolean;
}

/**
 * Situation d'un poste lié : à jour ; à mettre à jour (une publication plus récente de la même étude donne cette mesure) ;
 * absente de la publication la plus récente ; source retirée. Dans tous les cas le poste garde sa valeur.
 */
export type SituationMesure =
  | { readonly etat: "a-jour" | "source-retiree" }
  | { readonly etat: "a-mettre-a-jour"; readonly resultat: ResultatPublie; readonly avant: ValeurEconomique; readonly apres: ValeurEconomique; readonly nature: "modifiee" | "inchangee" }
  | { readonly etat: "absente-de-la-revision"; readonly revision: number };

export function situationMesure(p: PosteEconomique, recues: readonly PublicationRecue[]): SituationMesure | null {
  if (!p.mesure || p.valorisation.mode !== "unitaire") return null;
  const { publication, mesure, grandeur } = p.mesure;
  const lisibles = recues.flatMap((r) => (r.resultat && r.publication.etude === publication.etude ? [r.resultat] : []));
  const plus = lisibles.filter((r) => BigInt(r.publication.id) > BigInt(publication.id))
    .sort((a, b) => (BigInt(a.publication.id) < BigInt(b.publication.id) ? 1 : -1))[0];
  if (plus) {
    const lue = quantiteRecue(plus, mesure.cle, grandeur);
    if (!lue) return { etat: "absente-de-la-revision", revision: plus.publication.revision };
    const avant = p.valorisation.quantite;
    const inchangee = "valeur" in avant && avant.valeur === lue.quantite.valeur && memeUnite(avant.unite, lue.quantite.unite);
    return { etat: "a-mettre-a-jour", resultat: plus, avant, apres: lue.quantite, nature: inchangee ? "inchangee" : "modifiee" };
  }
  return { etat: lisibles.some((r) => r.publication.id === publication.id) ? "a-jour" : "source-retiree" };
}

/** Postes dont le lien contredit la valorisation : un forfait, ou une quantité qui n'est plus celle d'une mesure. */
export function liensMesureIncoherents(scenarios: readonly ScenarioEconomique[]): { scenario: string; poste: string }[] {
  return scenarios.flatMap((s) => s.postes.flatMap((p) =>
    p.mesure && (p.valorisation.mode !== "unitaire" || p.valorisation.quantite.etat !== "calculee") ? [{ scenario: s.id, poste: p.id }] : []));
}
