/**
 * Analyses du catalogue thématique branchées sur un résultat qualifié. Chaque producteur échoue seul : une source illisible
 * ne ferme que sa fiche. Rien n'est stocké, tout est relu avec les droits du moment. Le délai vaut pour l'ensemble : les
 * mesures les plus lourdes (bâti) passent en dernier, et ce qui n'a pas pu être calculé à temps le dit.
 */
import { NOMS_METHODES, NOMS_RUBRIQUES, rubriquesProuvees, type ResultatAnalyse } from "@parcours/geodata-model";
import type { ClientCalcul } from "../calcul-borne.js";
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
import { occupationSol } from "./territoire.js";
import { visibilite } from "./visibilite.js";
import { hierarchie, usages, voirie } from "./voies-batiments.js";

export const PRODUCTEURS: readonly Producteur[] = [topographie, courbes, pentes, visibilite, population, densite, occupationSol, prix, ensoleillement, ombres, transports,
  voirie, hierarchie, usages, equipements, hydrographie, activites, contraintes, isochrones, accessibilite,
  // Les deux calculs du bâti, les plus longs, passent après les autres mesures ; la synthèse reprend tous les résultats.
  pleinVide, morphologie, synthese, opportunites, demande];
export const MOTIF_LECTURE = "Le résultat de cette analyse n’a pas pu être relu.";
export const MOTIF_PREUVE = "Preuve incomplète.";
export const MOTIF_DELAI = "Le calcul a pris trop de temps.";
export const MOTIF_OCCUPE = "Trop de calculs en cours. Rouvrez le catalogue dans un instant.";

/** Le résultat est-il nommé en clair, et vaut-il ce que le producteur a déclaré, pour la zone demandée ? */
function conforme(p: Producteur, r: ResultatAnalyse, { zone }: Lecture): boolean {
  const evaluees = r.rubriques.filter((x) => x.etat === "évalué");
  if (!evaluees.length) return true;
  return p.methode !== null && p.droits.length > 0 && Object.hasOwn(NOMS_METHODES, p.methode.id) && r.rubriques.every((x) => Object.hasOwn(NOMS_RUBRIQUES, x.id))
    && r.analyse === p.analyse && r.methode?.id === p.methode.id && r.methode.version === p.methode.version
    && (r.portee?.genre !== "zone" || (r.portee.id === zone.id && r.portee.revision === zone.revision))
    && rubriquesProuvees(r).length === evaluees.length;
}

/** `calcul` : transaction bornée (`calculBorne`) dans laquelle chaque producteur a son point de reprise. */
export async function analysesDeLaZone(lecture: Lecture, producteurs: readonly Producteur[] = PRODUCTEURS,
  calcul?: Pick<ClientCalcul, "partie" | "fini">): Promise<ResultatAnalyse[]> {
  const resultats: ResultatAnalyse[] = [];
  for (const p of producteurs) {
    if (calcul?.fini()) {
      resultats.push(ferme(p.analyse, MOTIF_DELAI));
      continue;
    }
    await calcul?.partie("");
    const r = await p.lire({ ...lecture, deja: resultats }).catch((e: unknown) => ferme(p.analyse, (e as { code?: unknown } | null)?.code === "57014" ? MOTIF_DELAI : MOTIF_LECTURE));
    // Une requête refusée, même traitée par le producteur, laisse la transaction en échec : on revient au point de reprise.
    await calcul?.partie("RELEASE").catch(() => calcul.partie("ROLLBACK TO"));
    resultats.push(conforme(p, r, lecture) ? r : ferme(p.analyse, MOTIF_PREUVE));
  }
  return resultats;
}

/** Une analyse par la porte commune ; `lire` remplace la lecture du producteur pour un calcul demandé avec des paramètres. */
export async function analyser(lecture: Lecture, p: Producteur, lire: Producteur["lire"] = p.lire): Promise<ResultatAnalyse> {
  const r = await lire(lecture).catch(() => ferme(p.analyse, MOTIF_LECTURE));
  return conforme(p, r, lecture) ? r : ferme(p.analyse, MOTIF_PREUVE);
}
