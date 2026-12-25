/**
 * Analyses du catalogue thématique branchées sur un résultat qualifié. Chaque producteur échoue seul : une source illisible
 * ne ferme que sa fiche. Rien n'est stocké, tout est relu avec les droits du moment.
 */
import { rubriquesProuvees, type ResultatAnalyse } from "@parcours/geodata-model";
import { ferme, type Lecture, type Producteur } from "./contrat.js";
import { courbes, pentes, topographie } from "./relief.js";

export const PRODUCTEURS: readonly Producteur[] = [topographie, courbes, pentes];
export const MOTIF_LECTURE = "Le résultat de cette analyse n’a pas pu être relu.";
export const MOTIF_PREUVE = "Preuve incomplète.";

/** Le résultat vaut-il ce que le producteur a déclaré, pour la zone demandée ? */
function conforme(p: Producteur, r: ResultatAnalyse, { zone }: Lecture): boolean {
  const evaluees = r.rubriques.filter((x) => x.etat === "évalué");
  if (!evaluees.length) return true;
  return p.droits.length > 0 && r.analyse === p.analyse && r.methode?.id === p.methode.id && r.methode.version === p.methode.version
    && (r.portee?.genre !== "zone" || (r.portee.id === zone.id && r.portee.revision === zone.revision))
    && rubriquesProuvees(r).length === evaluees.length;
}

export async function analysesDeLaZone(lecture: Lecture, producteurs: readonly Producteur[] = PRODUCTEURS): Promise<ResultatAnalyse[]> {
  const resultats: ResultatAnalyse[] = [];
  for (const p of producteurs) {
    const r = await p.lire(lecture).catch(() => ferme(p.analyse, MOTIF_LECTURE));
    resultats.push(conforme(p, r, lecture) ? r : ferme(p.analyse, MOTIF_PREUVE));
  }
  return resultats;
}
