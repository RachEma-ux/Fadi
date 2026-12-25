/**
 * Processus des quantités (F11.4, F23.2) : relit le modèle de la Planche et répond à une demande, avec le même code pur
 * que l'API et la garde de l'écran. `null` : modèle illisible. Aucun accès à la base ni au réseau.
 */
import {
  BUDGET_METRE_CLASSE, comparerEstimatif, emprisesPourAgent, lireModelePlanche, mesurerChiffrage, quantitesPourAgent, type Modele,
} from "@parcours/sandbox-planche-model";
import { repondreAPart } from "./lecteur-a-part.js";
import type { DemandeQuantites } from "./quantites-a-part.js";

function repondre(m: Modele, d: DemandeQuantites) {
  switch (d.tache) {
    case "lignes": return mesurerChiffrage(m, d.portee, BUDGET_METRE_CLASSE);
    case "comparer": return comparerEstimatif(m, d.reference, BUDGET_METRE_CLASSE);
    case "quantites": return quantitesPourAgent(m, BUDGET_METRE_CLASSE);
    case "emprises": return emprisesPourAgent(m, d.objets, BUDGET_METRE_CLASSE);
  }
}

await repondreAPart((octets) => {
  const { modele, demande } = JSON.parse(octets.toString("utf8")) as { modele: unknown; demande: DemandeQuantites };
  const m = lireModelePlanche(modele);
  return { resultat: m ? repondre(m, demande) : null };
});
