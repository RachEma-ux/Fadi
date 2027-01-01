/**
 * Groupe partagé de Workers de Studio et ordonnanceur de la session (D.1-03, D.3-04).
 *
 * - Un seul groupe pour toute la session, de `CONCURRENCE_DEFAUT` emplacements (2) : un hôte (`HoteWorker`) par
 *   emplacement, créé paresseusement (aucun Worker avant la première tâche) puis réutilisé d'une tâche à l'autre.
 *   Jamais un Worker par cœur logique.
 * - Chaque hôte garde ses conventions : redémarrage du Worker à la demande suivante après un plantage, repli direct
 *   (fil principal) après trois échecs consécutifs, copie des charges (jamais de transfert vers le Worker).
 * - Les erreurs de l'hôte deviennent des `ErreurTache` : interrompu / illisible → `plantage` (reprise unique par
 *   l'ordonnanceur), délai → `delai`, annulée → `annulee`, indisponible → `indisponible`, calcul → `calcul`.
 * - Journal borné des événements de tâches (`journalTaches`), lisible par la recette (`globalThis.__fadiTaches`).
 * - Moteur `calcul` du gestionnaire des ressources (B.3-05, D.3-02, D.3-04) : la première création d'un Worker
 *   l'initialise, chaque tâche le garde actif, et sa libération (moteur inactif) arrête les Workers du groupe, recréés
 *   à la demande suivante — jamais un noyau par outil. La composition de la feuille est relevée en PERF-08.
 */
import { HoteWorker } from "../workers/hote-worker";
import { budgetNavigateur } from "../../../lib/calcul/budget";
import { executeurGroupe } from "../../../lib/calcul/pool";
import { executerDirectement } from "../workers/protocole";
import { validerValeurStudio } from "../workers/validation-messages";
import { TRAITEMENTS_STUDIO } from "../workers/traitements";
import { CONCURRENCE_DEFAUT, CONCURRENCE_FOND_DEFAUT, Ordonnanceur, type EvenementTache, type Executeur } from "./ordonnanceur";
import { enregistrerLiberationCalcul, ressourcesStudio } from "../chargement/ressources-studio";
import { perfStudio } from "../chargement/perf";
import { journalStudio } from "./journal-correlation";

/** Délai par défaut d'une tâche — borne de sûreté choisie par Fadi, pas une mesure. */
export const DELAI_TACHE_MS = 30_000;
/** Délai d'une lecture DXF (5 Mo au plus) — borne de sûreté choisie par Fadi, pas une mesure. */
export const DELAI_LECTURE_DXF_MS = 60_000;
/**
 * Temps laissé à un Worker du groupe pour charger son script avant d'en lancer un de secours — borne de sûreté choisie
 * par Fadi, pas une mesure. Sans elle, un script jamais reçu garderait son emplacement jusqu'au délai de la tâche, et
 * tout le fond (quantités, maillage 3D) attendrait derrière.
 */
export const DEMARRAGE_WORKER_MS = 4_000;
const TAILLE_JOURNAL = 200;

// Cœur neutre (ADR-COMPUTE-01, lot B2) : `lib/calcul/pool.ts`. Studio y injecte son accompagnement : le moteur `calcul`
// du gestionnaire des ressources reste actif pendant chaque tâche, et la composition de la feuille est mesurée (PERF-08).
export { versErreurTache } from "../../../lib/calcul/pool";

/** Exécuteur sur un groupe d'hôtes : l'emplacement désigne toujours le même hôte, donc le même Worker. */
export function executeurHotes(hotes: readonly HoteWorker[]): Executeur {
  let n = 0;
  return executeurGroupe(hotes, (nature) => {
    const fin = ressourcesStudio.utiliser("calcul", `tache:${nature}:${++n}`);
    const mesure = nature === "feuille.composer" ? perfStudio.debut("PERF-08", { nature }) : null;
    // Un abonné de la mesure qui lève ne retient jamais le moteur.
    return (issue) => { try { mesure?.fin({ issue }); } finally { fin(); } };
    // Un document de Studio et ses options sont des états immuables, repérés par leur révision : aucune copie de plus.
  }, { chargeImmuable: true });
}

let hotes: HoteWorker[] | null = null;
export function hotesStudio(): readonly HoteWorker[] {
  return (hotes ??= Array.from({ length: CONCURRENCE_DEFAUT }, (_, i) => new HoteWorker({
    creer: () => {
      const w = new Worker(new URL("../workers/studio.worker.ts", import.meta.url), { type: "module", name: `fadi-studio-${i + 1}` });
      ressourcesStudio.signalerInitialise("calcul");
      return w;
    },
    delaiMs: DELAI_TACHE_MS,
    demarrageMs: DEMARRAGE_WORKER_MS,
    direct: executerDirectement(TRAITEMENTS_STUDIO),
    // EX-063 : chaque valeur rendue par un Worker est validée selon sa nature avant d'être remise.
    valider: validerValeurStudio,
    // La place est prise par l'ordonnanceur, dont le délai ne doit pas courir pendant l'attente.
    budget: null,
  })));
}

// Libération du moteur `calcul` : les Workers du groupe sont arrêtés (aucune tâche en cours : le moteur est inactif).
enregistrerLiberationCalcul(() => { for (const h of hotes ?? []) h.arreter(); });

export const journalTaches: EvenementTache[] = [];
function noter(e: EvenementTache): void {
  // Corrélation commande ↔ tâche par identifiants non sensibles (EX-095) : ni charge, ni résultat, ni géométrie.
  journalStudio.noterTache(e);
  journalTaches.push(e);
  if (journalTaches.length > TAILLE_JOURNAL) journalTaches.splice(0, journalTaches.length - TAILLE_JOURNAL);
}

let ordonnanceur: Ordonnanceur | null = null;
export function ordonnanceurStudio(): Ordonnanceur {
  if (!ordonnanceur) {
    ordonnanceur = new Ordonnanceur({
      executer: executeurHotes(hotesStudio()), delaiMs: DELAI_TACHE_MS,
      // IF-007 : sans Worker vivant sur cet emplacement, la tâche commence par charger son script (`loading`).
      aCharger: (_nature, emplacement) => { const h = hotesStudio()[emplacement % CONCURRENCE_DEFAUT]!; return typeof Worker !== "undefined" && !h.vivant && !h.indisponible; },
      concurrence: CONCURRENCE_DEFAUT, concurrenceFond: CONCURRENCE_FOND_DEFAUT, surEvenement: noter, budget: budgetNavigateur,
    });
    (globalThis as { __fadiTaches?: unknown }).__fadiTaches = { journal: journalTaches };
  }
  return ordonnanceur;
}

/** Un hôte a abandonné son Worker après trois échecs : ses calculs se font sur le fil principal. */
export const groupeEnRepli = (): boolean => hotes !== null && hotes.some((h) => h.indisponible && h.repli);
