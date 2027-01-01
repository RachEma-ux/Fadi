import type { ComparaisonEvaluee, RevisionEtude } from "@parcours/domain-model";

/** Où le résultat cité s'affiche dans Comparer. */
export type SourceExplication = "scores" | "preuves" | "contraintes" | "sensibilite";
type Sensibilite = Extract<ComparaisonEvaluee["sensibilite"], { etat: "evaluee" }>;
type Motif = Extract<ComparaisonEvaluee["variantes"][number], { etat: "non_evaluee" }>["motif"]
  | Extract<ComparaisonEvaluee["profils"][number]["scores"][number], { etat: "non_evaluee" }>["motif"];

export type Explication = { readonly scenarios: readonly RevisionEtude[]; readonly source: SourceExplication } & (
  | { readonly genre: "rang"; readonly rang: number; readonly score: number | null }
  | { readonly genre: "critere"; readonly critereId: string; readonly ecart: number }
  | { readonly genre: "sensibilite"; readonly changement: Sensibilite["paires"][number]["changement"] }
  | { readonly genre: "ecartee" }
  | { readonly genre: "non-classee"; readonly motif: Motif });

const memes = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;

/** Critère qui sépare le plus une paire ; `null` si aucun ne se détache : rien n'est choisi à la place de la personne. */
function critereDominant(contributions: Sensibilite["paires"][number]["contributions"]) {
  const tries = contributions.map(c => ({ critereId: c.critereId, ecart: Math.abs(c.ecartInitial) })).sort((a, b) => b.ecart - a.ecart);
  const [premier, second] = tries;
  return premier && premier.ecart > 0 && premier.ecart !== second?.ecart ? premier : null;
}

/**
 * STU-218 : Harmonie explique une comparaison en reprenant ce que l'écran affiche, chaque phrase avec sa source. Aucun
 * calcul de score, aucune valeur nouvelle, aucun conseil. `profil` : le jeu de poids que les cartes montrent.
 */
export function expliquerComparaison(evaluation: ComparaisonEvaluee | undefined, profilId: string | undefined): Explication[] {
  if (!evaluation) return [];
  const profil = evaluation.profils.find(p => p.id === profilId);
  const premier = profil?.classement.find(ligne => ligne.rang === 1);
  const score = premier?.scenarios.length === 1 ? profil?.scores.find(s => memes(s.scenario, premier.scenarios[0]!)) : undefined;
  const explications: Explication[] = premier
    ? [{ genre: "rang", scenarios: premier.scenarios, rang: 1, score: score?.etat === "evaluee" ? score.score : null, source: "scores" }] : [];
  // Les écarts entre variantes ne s'affichent que dans la section Sensibilité : sans elle, ils ne sont pas cités.
  if (evaluation.sensibilite.etat === "evaluee") {
    for (const paire of evaluation.sensibilite.paires) {
      const dominant = critereDominant(paire.contributions);
      if (dominant) explications.push({ genre: "critere", scenarios: paire.scenarios, ...dominant, source: "sensibilite" });
      explications.push({ genre: "sensibilite", scenarios: paire.scenarios, changement: paire.changement, source: "sensibilite" });
    }
  }
  for (const variante of evaluation.variantes) {
    const scenarios = [variante.scenario];
    if (variante.etat === "ecartee") explications.push({ genre: "ecartee", scenarios, source: "contraintes" });
    else {
      const lu = profil?.scores.find(s => memes(s.scenario, variante.scenario));
      const motif = variante.etat === "non_evaluee" ? variante.motif : lu?.etat === "non_evaluee" ? lu.motif : null;
      if (motif) explications.push({ genre: "non-classee", scenarios, motif, source: motif === "contrainte_non_evaluee" ? "contraintes" : "preuves" });
    }
  }
  return explications;
}
