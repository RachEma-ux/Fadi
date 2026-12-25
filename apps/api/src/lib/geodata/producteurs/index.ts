/**
 * Analyses du catalogue thématique branchées sur un résultat qualifié. Chaque producteur échoue seul : une source illisible
 * ne ferme que sa fiche. Rien n'est stocké, tout est relu avec les droits du moment.
 */
import { NOMS_METHODES, NOMS_RUBRIQUES, rubriquesProuvees, type ResultatAnalyse } from "@parcours/geodata-model";
import { ferme, type Lecture, type Producteur } from "./contrat.js";
import { activites, contraintes, equipements, hydrographie } from "./objets-sources.js";
import { morphologie, pleinVide } from "./morphologie.js";
import { densite, population } from "./population.js";
import { prix } from "./prix.js";
import { courbes, pentes, topographie } from "./relief.js";
import { accessibilite, isochrones } from "./reseau.js";
import { ombres, transports } from "./sans-resultat.js";
import { ensoleillement } from "./soleil.js";
import { demande, opportunites, synthese } from "./synthese.js";
import { visibilite } from "./visibilite.js";
import { hierarchie, usages, voirie } from "./voies-batiments.js";

export const PRODUCTEURS: readonly Producteur[] = [topographie, courbes, pentes, pleinVide, morphologie, visibilite, population, densite, prix, ensoleillement, ombres, transports,
  voirie, hierarchie, usages, equipements, hydrographie, activites, contraintes, isochrones, accessibilite,
  // Toujours en dernier : la synthèse reprend les résultats des autres.
  synthese, opportunites, demande];
export const MOTIF_LECTURE = "Le résultat de cette analyse n’a pas pu être relu.";
export const MOTIF_PREUVE = "Preuve incomplète.";

/** Le résultat est-il nommé en clair, et vaut-il ce que le producteur a déclaré, pour la zone demandée ? */
function conforme(p: Producteur, r: ResultatAnalyse, { zone }: Lecture): boolean {
  const evaluees = r.rubriques.filter((x) => x.etat === "évalué");
  if (!evaluees.length) return true;
  return p.methode !== null && p.droits.length > 0 && Object.hasOwn(NOMS_METHODES, p.methode.id) && r.rubriques.every((x) => Object.hasOwn(NOMS_RUBRIQUES, x.id))
    && r.analyse === p.analyse && r.methode?.id === p.methode.id && r.methode.version === p.methode.version
    && (r.portee?.genre !== "zone" || (r.portee.id === zone.id && r.portee.revision === zone.revision))
    && rubriquesProuvees(r).length === evaluees.length;
}

export async function analysesDeLaZone(lecture: Lecture, producteurs: readonly Producteur[] = PRODUCTEURS): Promise<ResultatAnalyse[]> {
  const resultats: ResultatAnalyse[] = [];
  for (const p of producteurs) resultats.push(await analyser({ ...lecture, deja: resultats }, p));
  return resultats;
}

/** Une analyse par la porte commune ; `lire` remplace la lecture du producteur pour un calcul demandé avec des paramètres. */
export async function analyser(lecture: Lecture, p: Producteur, lire: Producteur["lire"] = p.lire): Promise<ResultatAnalyse> {
  const r = await lire(lecture).catch(() => ferme(p.analyse, MOTIF_LECTURE));
  return conforme(p, r, lecture) ? r : ferme(p.analyse, MOTIF_PREUVE);
}
