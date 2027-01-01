import { calculBorne } from "../calcul-borne.js";
import type { Executeur } from "../terrain/services.js";
import { ferme, type Lecture, type Producteur } from "./contrat.js";
import { analysesDeLaZone, MOTIF_DELAI, MOTIF_OCCUPE, PRODUCTEURS } from "./index.js";

const REPRISES = 5, PAUSE_REPRISE_MS = 300;

/**
 * Analyses d'une zone, hors de toute transaction de l'appelant : chacune échoue seule, toutes dans le délai commun. Une autre
 * demande du même compte coupe la précédente ; le temps qu'elle s'arrête, celle-ci patiente.
 */
export async function analysesBornees(auteur: string, reponse: Parameters<typeof calculBorne>[1], lecture: Omit<Lecture, "ex" | "deja">,
  producteurs: readonly Producteur[] = PRODUCTEURS) {
  const fermees = (motif: string) => producteurs.map((p) => ferme(p.analyse, motif));
  for (let essai = 0; ; essai++) {
    const issue = await calculBorne(auteur, reponse, (client) => analysesDeLaZone({ ...lecture, ex: client as unknown as Executeur }, producteurs, client));
    if (issue.etat === "fait") return issue.valeur;
    if (issue.etat === "abandonne") return [];
    if (issue.etat === "delai") return fermees(MOTIF_DELAI);
    if (essai === REPRISES) return fermees(MOTIF_OCCUPE);
    await new Promise((suite) => setTimeout(suite, PAUSE_REPRISE_MS));
  }
}
