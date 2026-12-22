import {
  controlerNiveau, lireValeur, partDuPays, type ControleNiveau, type SourceStatistique, type StatistiquesTerritoire,
} from "@parcours/geodata-model";
import { VERSION_CONSULTABLE, type Executeur } from "./acces.js";
import { lireSeriesRecensement, rapprocherSeries, versionsRecensement } from "./demographie-lecture.js";
import { statistiqueTerritoriale } from "./statistiques-territoriales.js";

/** L'indicateur du recensement, total des milieux et des sexes ; jamais une déclinaison. */
const POPULATION_LEGALE = `i.titre = 'Population légale' AND i.unite = 'personnes' AND i.nature = 'source'
  AND i.modalite IS NULL AND i.milieu = 'ensemble' AND i.sexe = 'ensemble'`;

export interface CoucheFiche {
  id: string; versionId: string; sourceId: string; privee: boolean; attribution: string; licence: string;
}

/**
 * B4. Statistiques d'un territoire pour sa fiche. La couche est déjà consultable et autorisée au calcul ; tout est lu
 * dans l'instantané de l'appelant. `null` si l'objet est absent ou si la couche ne porte pas la population légale.
 */
export async function statistiquesFiche(ex: Executeur, espaceId: string, couche: CoucheFiche, code: string): Promise<StatistiquesTerritoire | null> {
  const { rows } = await ex.query<{ indicateur: string; unite: string; periode: string | null; valeur: number | null; motif: string | null }>(`
    SELECT i.id AS indicateur, i.unite, i.periode, a.valeur, a.motif_absence AS motif
    FROM geodata_objets o JOIN geodata_indicateurs i ON i.couche_id = o.couche_id
    LEFT JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = o.code
    WHERE o.couche_id = $1 AND o.code = $2 AND ${POPULATION_LEGALE}`, [couche.id, code]);
  if (rows.length !== 1) return null;
  const ligne = rows[0]!;
  const population = lireValeur(ligne.valeur, ligne.motif);
  const zone = { versionId: couche.versionId, coucheId: couche.id, code, indicateurId: ligne.indicateur };

  const { series, sources } = await lireSeriesRecensement(ex, await versionsRecensement(ex, espaceId));
  // Donnée privée : elle n'est jamais rapportée au total du recensement commun.
  const royaume = couche.privee || series.royaume?.lignes.length !== 1 ? null : series.royaume;
  const pays = royaume && { date: royaume.periode, unite: "personnes", mesure: lireValeur(royaume.lignes[0]!.population, null) };

  return {
    periode: ligne.periode,
    population,
    densite: await densite(ex, espaceId, zone, population.valeur !== null),
    part: partDuPays({ date: ligne.periode ?? "", unite: ligne.unite, mesure: population }, pays),
    evolution: await evolution(ex, espaceId, couche.sourceId, zone, ligne.periode),
    controle: controle(series),
    sources: provenance([
      { attribution: couche.attribution, licence: couche.licence, periode: ligne.periode ?? "" },
      ...sources,
    ]),
  };
}

type Zone = { versionId: string; coucheId: string; code: string; indicateurId: string };

async function densite(ex: Executeur, espaceId: string, zone: Zone, avecValeur: boolean): Promise<StatistiquesTerritoire["densite"]> {
  const r = await statistiqueTerritoriale(ex, espaceId, { operation: "densite-km2", zone });
  if (!r) return { mesure: lireValeur(null, "non-evaluee"), raison: "sans-contour" };
  if (r.mesure.valeur !== null) return { mesure: r.mesure, raison: null };
  return { mesure: r.mesure, raison: !avecValeur ? "sans-valeur" : r.mesure.motifAbsence === "hors-couverture" ? "contour-incomplet" : "sans-contour" };
}

/** Évolution depuis le recensement précédent de la même série. Sans lui, la raison distingue « un seul recensement en
 * base » de « pas d'observation antérieure pour ce territoire ». */
async function evolution(ex: Executeur, espaceId: string, sourceId: string, zone: Zone, periode: string | null): Promise<StatistiquesTerritoire["evolution"]> {
  const { rows: [reference] } = await ex.query<Zone & { periode: string }>(`
    SELECT v.id AS "versionId", c.id AS "coucheId", o.code, i.id AS "indicateurId", i.periode
    FROM geodata_versions v JOIN geodata_couches c ON c.version_id = v.id
    JOIN geodata_indicateurs i ON i.couche_id = c.id JOIN geodata_objets o ON o.couche_id = c.id AND o.code = $3
    WHERE ${VERSION_CONSULTABLE("v", "$1")} AND v.source_id = $2 AND ${POPULATION_LEGALE}
      AND i.periode ~ '^RGPH [0-9]{4}$' AND i.periode < $4
    ORDER BY i.periode DESC, v.publiee_le DESC NULLS LAST, v.id DESC LIMIT 1`, [espaceId, sourceId, zone.code, periode ?? ""]);
  if (!reference) {
    const { rows: [n] } = await ex.query<{ recensements: number }>(`
      SELECT count(DISTINCT i.periode)::int AS recensements
      FROM geodata_versions v JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_indicateurs i ON i.couche_id = c.id
      WHERE ${VERSION_CONSULTABLE("v", "$1")} AND ${POPULATION_LEGALE} AND i.periode ~ '^RGPH [0-9]{4}$'`, [espaceId]);
    return { mesure: lireValeur(null, "non-evaluee"), raison: n?.recensements === 1 ? "un-seul-recensement" : "sans-reference", depuis: null };
  }
  const { periode: depuis, ...observation } = reference;
  const r = await statistiqueTerritoriale(ex, espaceId, { operation: "evolution-pourcent", zone, reference: observation });
  if (r?.mesure.valeur != null) return { mesure: r.mesure, raison: null, depuis };
  const mesure = r?.mesure ?? lireValeur(null, "non-evaluee");
  const comparable = mesure.motifAbsence !== "non-comparable" && mesure.motifAbsence !== "hors-couverture";
  return { mesure, raison: !r ? "sans-reference" : comparable ? "sans-valeur" : "non-comparable", depuis };
}

/** Régions, provinces et communes face au total du pays. Des séries incohérentes (code répété, autre recensement) ne
 * donnent aucun contrôle plutôt qu'un contrôle faux. */
function controle(series: Parameters<typeof rapprocherSeries>[0]): StatistiquesTerritoire["controle"] {
  let r: ReturnType<typeof rapprocherSeries>;
  try { r = rapprocherSeries(series); } catch { return null; }
  if (!r || !r.royaume.effectif) return null;
  const pays = r.royaume.effectif;
  const niveaux: ControleNiveau[] = (["regions", "provinces", "communes"] as const).map((n) => controlerNiveau(n, pays, r[n]));
  return { pays, niveaux };
}

function provenance(lues: readonly { attribution: string; licence: string; periode: string }[]): SourceStatistique[] {
  const sources = new Map<string, { attribution: string; periode: string; licences: string[] }>();
  for (const { attribution, licence, periode } of lues) {
    const cle = JSON.stringify([attribution, periode]);
    const s = sources.get(cle) ?? { attribution, periode, licences: [] };
    if (licence.trim() && !s.licences.includes(licence)) s.licences.push(licence);
    sources.set(cle, s);
  }
  return [...sources.values()];
}
