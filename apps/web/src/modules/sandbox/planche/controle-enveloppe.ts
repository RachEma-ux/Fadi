/**
 * Lancement du contrôle de l'enveloppe hors du fil principal (cas 4, étape 7c). Un seul travailleur, créé à la première
 * demande ; une demande plus récente rend caduques les précédentes (seul le dernier résultat est rendu).
 *
 * Compute Engine, lot B3-b (ADR-COMPUTE-01, suite du pilote B3) : le cycle du travailleur est celui de l'hôte commun
 * `lib/calcul/hote-worker.ts`. Le « dernier résultat seul » est le canal de l'hôte (une demande plus récente écarte la
 * précédente, `remplacee`) ; l'arrêt est `arreter()` de l'hôte (la demande suivante recrée le travailleur). Comme avant,
 * aucun délai n'est imposé au contrôle (borne technique : la plus longue attente d'une minuterie). Contrat inchangé pour
 * la Planche (essais de caractérisation `hors-fil-b3b.test.ts`). Seule différence : un travailleur qui tombe rend une
 * erreur au lieu de laisser le contrôle en attente sans fin.
 */
import type { Modele, ResultatControleEnveloppe } from "@parcours/sandbox-planche-model";
import { estEcartee, HoteWorker } from "../../../lib/calcul/hote-worker";
import { messageCalcul } from "./message-calcul";
import { NATURE_ENVELOPPE, type DemandeControleEnveloppe, type ReponseControleEnveloppe } from "./enveloppe-traitements";

const creerTravailleur = (): Worker => new Worker(new URL("./enveloppe-planche.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-enveloppe" });

/** Aucun délai imposé au contrôle : la plus longue attente qu'accepte `setTimeout` (2³¹ − 1 ms, environ 24 jours). */
const SANS_DELAI_MS = 2 ** 31 - 1;
const CANAL = "planche.enveloppe";

export interface ControleurEnveloppe {
  demander(m: Modele): void;
  arreter(): void;
}

export function creerControleurEnveloppe(rendre: (r: ResultatControleEnveloppe | null, erreur: string | null) => void, creer: () => Worker = creerTravailleur): ControleurEnveloppe {
  const hote = new HoteWorker({
    creer,
    delaiMs: SANS_DELAI_MS,
    // Contrôle lancé par l'application pendant le dessin : il passe après les calculs demandés.
    fond: true,
    // Comme avant : toujours le travailleur fourni par `creer` (jamais de calcul direct sur le fil principal).
    workerDisponible: () => true,
  });
  return {
    demander(m) {
      const demande: DemandeControleEnveloppe = { modele: m };
      hote.demander<ReponseControleEnveloppe>(NATURE_ENVELOPPE, demande, { canal: CANAL, chargeImmuable: true }).then(
        (r) => rendre(r.resultat, null),
        (e: unknown) => { if (!estEcartee(e)) rendre(null, messageCalcul(e)); },
      );
    },
    arreter() {
      hote.arreter();
    },
  };
}
