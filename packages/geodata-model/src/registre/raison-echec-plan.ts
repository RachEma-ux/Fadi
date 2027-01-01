/**
 * Raison d'échec d'un plan d'acquisition, telle qu'on la montre. Le message gardé par l'exécution peut porter une adresse
 * interne, un chemin du serveur ou un extrait d'erreur : il n'est jamais rendu. Seule une raison de cette liste fermée
 * sort du serveur ; un message non reconnu est dit « interrompu », jamais deviné.
 */
export const LIBELLES_RAISONS_ECHEC = {
  budget: "Le budget du plan est dépassé ou nul.",
  quota: "Le quota de requêtes ou d’octets de la lecture est épuisé.",
  duree: "La durée maximale de l’acquisition est dépassée.",
  cache: "La durée du cache du service ne correspond pas à celle du plan.",
  copie: "Le service de lecture à distance n’est pas réglé pour lire cette source sans copie.",
  fiche: "La fiche approuvée est introuvable, incomplète ou ne convient pas à ce plan.",
  confidentialite: "Une demande privée ne peut pas interroger un service externe.",
  service: "Aucun service d’acquisition n’est prêt pour ce type de fiche.",
  stockage: "Le stockage des fichiers n’est pas configuré ou ne répond pas.",
  base: "La base de données de Fadi n’a pas répondu à temps.",
  indisponible: "Le fournisseur est indisponible ou demande d’attendre avant une nouvelle lecture.",
  source: "La source n’a pas répondu ou a refusé la lecture.",
  reponse: "La réponse de la source est invalide ou inattendue.",
  donnees: "Les données reçues ou archivées sont illisibles, modifiées ou ne correspondent pas à la fiche.",
  import: "L’import des données n’a pas abouti.",
  conditions: "Les conditions du plan ont changé pendant l’exécution.",
  interrompu: "L’exécution s’est arrêtée sur une erreur non précisée.",
} as const;
export type RaisonEchecPlan = keyof typeof LIBELLES_RAISONS_ECHEC;

/**
 * Première règle reconnue ; ordre du plus précis au plus général. Un motif faux trompe plus qu'un motif absent : une règle
 * ne reconnaît que les phrases écrites par ce dépôt ou un code d'erreur sans ambiguïté. Un « ECONNREFUSED » ou un délai
 * nus peuvent venir de la base comme de la source : ils restent « non précisés ».
 */
const REGLES: readonly (readonly [RaisonEchecPlan, RegExp])[] = [
  ["import", /^Chaîne d'import/],
  ["conditions", /^(Conditions |Bail perdu|Version modifiée|Droits modifiés|Plan ou bail inactif)/],
  ["confidentialite", /garde de confidentialité/],
  ["base", /canceling statement due to|^Query read timeout|^timeout expired|timeout exceeded when trying to connect|^Connection terminated|^terminating connection|:5432\b/i],
  ["stockage", /stockage_objet_non_configure|^stockage objet : |^reprise : stockage objet|^Racine du stockage|\bENOSPC\b/],
  ["cache", /dur[ée]e de vie d[eu] (?:de )?cache|durée de vie du cache/i],
  ["copie", /^Le service distant ne lit pas .* sans copie/],
  ["quota", /^Quota de requêtes ou d'octets épuisé/],
  ["duree", /^Durée d'acquisition dépassée/],
  ["budget", /budget/i],
  ["service", /^(Aucun adaptateur|Aucun transport|Connecteur sans mandat|Compte du lanceur)/],
  ["fiche", /^(Fiche |Modalité |Fenêtre hors de l'emprise|Adresse de référence hors)/],
  ["indisponible", /^Fournisseur indisponible|^Reprise prématurée|HTTP (?:429|5\d\d)\b/],
  ["source", /fetch failed|HTTP \d{3}\b|statut \d{3}\b|ENOTFOUND|EAI_AGAIN|injoignable|^Reprise interdite après refus|aborted due to timeout/],
  ["reponse", /^(Réponse refusée par le connecteur|Page JSON illisible|Page REST sans|Collection OGC\/STAC invalide|Pagination ambiguë|Lecture hors limites ou redirection|Retry-After invalide|Entité invalide|Cycle ou doublon|Lien |Réponse distante|Plage distante|Content-Range distant|L'origine ignore les plages|En-tête distant illisible)/],
  ["donnees", /empreinte (?:reçue|différente|relue)|différente de celle de la fiche|différente de la base|altérée?\b|tronqué|source (?:distante )?a changé/],
];

export function raisonEchecPlan(message: string | null | undefined): RaisonEchecPlan {
  const m = message?.trim();
  return (m && REGLES.find(([, regle]) => regle.test(m))?.[0]) || "interrompu";
}
