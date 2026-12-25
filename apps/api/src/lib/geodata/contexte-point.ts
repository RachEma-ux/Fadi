/**
 * Contexte d'un point (B3) : une seule lecture pour « Que sait-on d'ici ? ». Assemble les modules de lecture existants
 * (occupation du sol, population estimée, vent, climat) ; n'écrit rien, n'appelle aucun fournisseur et ne garde aucune
 * position. La version lue est la dernière publiée du catalogue commun ; chaque module refait ses contrôles de droits, de
 * qualification et d'archive, et une version refusée n'est jamais remplacée par une autre. Une lecture qui échoue ne
 * retire que sa rubrique : elle devient « non évaluée » avec cette raison, les autres restent servies.
 */
import { espacementMetrique, type ContextePoint, type LectureContexte, type SourceContextePoint } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { blocagesClimat } from "./climat.js";
import { lireEstimationWorldPop } from "./demographie-lecture.js";
import { bilanEnvironnement, MANQUE_BRUIT, MANQUE_RISQUES } from "./environnement.js";
import { dansGrille } from "./raster.js";
import { bilanVentG12 } from "./vent.js";

const OCCUPATION = "esa-worldcover-mar-occupation-sol";
const POPULATION = "worldpop-mar-population-2020";

const manque = (motif: string | null, pieces: readonly string[] = []): LectureContexte<never> => ({ etat: "non-evaluee", motif, pieces });

/** Raison montrée quand une lecture échoue ; la cause reste dans le journal du serveur, sans la position. */
export const LECTURE_ECHOUEE = "La lecture de cette rubrique a échoué. Les autres rubriques restent affichées.";

async function isoler<K extends keyof ContextePoint>(rubrique: K, lire: () => Promise<ContextePoint[K]>): Promise<ContextePoint[K] | LectureContexte<never>> {
  try {
    return await lire();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", message: "contexte_point_lecture", rubrique, cause: e instanceof Error ? e.message : "inconnue" }));
    return manque(LECTURE_ECHOUEE);
  }
}

function source(s: { periode: string; attribution: string; licence: string }, precision: string | null, pasDegres: readonly number[], lat: number): SourceContextePoint {
  const { pasX, pasY } = espacementMetrique(lat, pasDegres[0]!, pasDegres[1]!);
  return { periode: s.periode, attribution: s.attribution, licence: s.licence, precision, celluleM: [pasX, pasY] };
}

export async function contextePoint(ex: Executeur, lon: number, lat: number): Promise<ContextePoint> {
  const { rows } = await ex.query<{ cle: string; id: string }>(`
    SELECT DISTINCT ON (s.cle) s.cle, v.id FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
     WHERE s.cle = ANY($1::text[]) AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee'
     ORDER BY s.cle, v.publiee_le DESC NULLS LAST, v.id DESC`, [[OCCUPATION, POPULATION]]);
  const version = (cle: string) => rows.find((r) => r.cle === cle)?.id ?? "";

  // L'une après l'autre : une demande n'occupe qu'une connexion.
  const occupationSol = await isoler("occupationSol", async () => {
    const { occupationSol: sol } = await bilanEnvironnement(ex, version(OCCUPATION), lon, lat);
    return sol.etat === "classe dominante"
      ? { etat: "evaluee", valeur: sol.valeur, source: source(sol.source, sol.source.precision, sol.source.pasDegres, lat) }
      : manque(sol.motif);
  });
  const population = await isoler("population", async () => {
    const estimation = await lireEstimationWorldPop(ex, version(POPULATION), lon, lat);
    if (!estimation) return manque("Version WorldPop unique, publiée, qualifiée, archivée et autorisée requise.");
    if (estimation.valeur === null) {
      return manque(dansGrille(estimation.emprise, lon, lat) ? "Cellule sans donnée à cet endroit." : "Lieu hors de l’emprise de la source.");
    }
    return { etat: "evaluee", valeur: { habitants: estimation.valeur }, source: source(estimation.source, estimation.source.precision_donnees, estimation.pasDegres, lat) };
  });
  const roseDesVents = await isoler("roseDesVents", async () => {
    const { roseDesVents: rose } = await bilanVentG12(ex);
    return manque(rose.motif, rose.piecesManquantes);
  });
  const temperature = await isoler("temperature", async () => {
    const { profils } = await blocagesClimat(ex, null);
    // Température de l'air : pièces des observations de stations (les précipitations du même dossier ne la concernent pas).
    const air = profils.produits.find((p) => p.id === "MA-DGM")?.manquants;
    return manque(profils.motif, air ? [
      air.produit, air.edition, air.resolution, air.couverture, air.validation, ...(air.registre ? [air.registre] : []),
      ...new Set(air.droits.map((d) => d.piece)),
    ] : []);
  });
  return { occupationSol, population, bruit: manque(null, [MANQUE_BRUIT]), risques: manque(null, [MANQUE_RISQUES]), roseDesVents, temperature };
}
