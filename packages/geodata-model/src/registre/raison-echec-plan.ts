/**
 * Raison d'échec d'un plan d'acquisition, telle qu'on la montre. Le message gardé par l'exécution peut porter une adresse
 * interne, un chemin du serveur ou un extrait d'erreur : il n'est jamais rendu. Seule une raison de cette liste fermée
 * sort du serveur ; un message non reconnu est dit « interrompu », jamais deviné.
 */
export const LIBELLES_RAISONS_ECHEC = {
  budget: "Le budget du plan est dépassé ou nul.",
  cache: "La durée du cache du service ne correspond pas à celle du plan.",
  fiche: "La fiche approuvée est introuvable, incomplète ou ne convient pas à cette modalité.",
  confidentialite: "Une demande privée ne peut pas interroger un service externe.",
  service: "Aucun service d’acquisition n’est prêt pour ce type de fiche.",
  source: "La source n’a pas répondu ou a refusé la lecture.",
  donnees: "Les données reçues sont illisibles, modifiées ou ne correspondent pas à la fiche.",
  import: "L’import des données n’a pas abouti.",
  conditions: "Les conditions du plan ont changé pendant l’exécution.",
  interrompu: "L’exécution s’est arrêtée sur une erreur non précisée.",
} as const;
export type RaisonEchecPlan = keyof typeof LIBELLES_RAISONS_ECHEC;

/** Première règle reconnue ; ordre du plus précis au plus général. */
const REGLES: readonly (readonly [RaisonEchecPlan, RegExp])[] = [
  ["import", /^Chaîne d'import/],
  ["conditions", /^(Conditions |Bail perdu|Version modifiée|Reprise )/],
  ["confidentialite", /garde de confidentialité/],
  ["cache", /dur[ée]e de vie d[eu] (?:de )?cache|durée de vie du cache/i],
  ["budget", /budget/i],
  ["service", /^(Aucun adaptateur|Aucun transport|Connecteur sans mandat|Compte du lanceur)/],
  ["fiche", /^(Fiche |Modalité )/],
  ["donnees", /empreinte|illisible|invalide|altérée|Float32|hors de l'emprise|^Stockage /i],
  ["source", /fetch failed|HTTP \d{3}|statut \d{3}|ECONN|ENOTFOUND|ETIMEDOUT|timeout|délai/i],
];

export function raisonEchecPlan(message: string | null | undefined): RaisonEchecPlan {
  const m = message?.trim();
  return (m && REGLES.find(([, regle]) => regle.test(m))?.[0]) || "interrompu";
}
