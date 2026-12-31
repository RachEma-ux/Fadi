/**
 * Fiche « visibilité » : relit le calcul de la Carte au point d'un relevé attesté, quand ce point est dans la zone. Aucun
 * obstacle n'est déduit d'un bâti sans relevé ; deux relevés dans la zone ne sont jamais départagés.
 */
import { MOTIFS_VISIBILITE, rubrique, type ResultatAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { sourcePubliee } from "../terrain/services.js";
import { lireVisibilite } from "../visibilite.js";
import { ferme, type Declaration, type Lecture, type Producteur } from "./contrat.js";

export const MOTIFS_FICHE_VISIBILITE = {
  absent: "Aucun relevé attesté des obstacles dans cette zone.",
  plusieurs: "Plusieurs relevés attestés dans cette zone : choisissez le point dans la Carte.",
} as const;
const VISIBILITE = { analyse: "visibilité", methode: { id: "geodata.visibilite", version: "1-e" }, droits: ["calcul", "stockage", "commercial"] } as const satisfies Declaration;

/** Points d'observation des relevés publiés et qualifiés ; les pièces et les droits sont vérifiés ensuite par le calcul. */
const SQL_POINTS = `WITH releves AS MATERIALIZED (
    SELECT r.contenu FROM geodata_fichiers r JOIN geodata_sources s ON s.cle = r.source_cle AND s.espace_id IS NULL
      JOIN geodata_versions m ON m.source_id = s.id AND m.empreinte = r.empreinte AND m.etat = 'publiee' AND m.espace_id IS NULL
        AND m.qualification = 'qualifiee' AND NOT m.synthetique
    WHERE r.role = 'reference' AND r.retire_le IS NULL AND r.chemin LIKE 'references/%.json'),
  points AS (SELECT DISTINCT v->'terrain'->>'versionId' AS "versionId",
      (v->'objet'->'ancre'->>'lon')::float8 AS lon, (v->'objet'->'ancre'->>'lat')::float8 AS lat
    FROM releves CROSS JOIN LATERAL (SELECT convert_from(contenu, 'UTF8')::jsonb->'visibilite' AS v) j WHERE jsonb_typeof(v) = 'object')
  SELECT * FROM points WHERE "versionId" IS NOT NULL
    AND ST_Covers(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326), ST_SetSRID(ST_MakePoint(lon, lat), 4326)) LIMIT 2`;

/** Relevé et objet : nom, version et droits d'attribution tels que publiés. */
async function sourcesPubliees({ ex }: Lecture, ids: readonly string[]): Promise<SourceAnalyse[]> {
  const { rows } = await ex.query<SourceAnalyse>(`SELECT s.titre AS nom, v.libelle AS edition, to_char(v.publiee_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "publieeLe",
      v.id AS version, v.empreinte, v.periode, v.licence, v.attribution
    FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id WHERE v.id = ANY($1::text[]) AND v.etat = 'publiee' ORDER BY array_position($1::text[], v.id)`, [ids]);
  return rows;
}

async function lire(l: Lecture): Promise<ResultatAnalyse> {
  const { rows } = await l.ex.query<{ versionId: string; lon: number; lat: number }>(SQL_POINTS, [l.zone.geo]);
  const [point] = rows;
  if (!point) return ferme(VISIBILITE.analyse, MOTIFS_FICHE_VISIBILITE.absent);
  if (rows.length > 1) return ferme(VISIBILITE.analyse, MOTIFS_FICHE_VISIBILITE.plusieurs);
  const r = await lireVisibilite(l.ex, l.stockage, point);
  if (r.valeur === null) return ferme(VISIBILITE.analyse, MOTIFS_VISIBILITE[r.motif] ?? MOTIFS_VISIBILITE["indisponible"]!);
  const { provenance: p, ciel, isoviste } = r.valeur;
  const terrain = await sourcePubliee(l.ex, p.terrain);
  const ids = [...new Set([p.version, p.objet])];
  const publiees = await sourcesPubliees(l, ids);
  if (publiees.length !== ids.length) return ferme(VISIBILITE.analyse, MOTIFS_VISIBILITE["preuves"]!);
  const sources: SourceAnalyse[] = [...publiees, { nom: terrain.titre, edition: terrain.edition, publieeLe: terrain.publieeLe, version: terrain.id,
    empreinte: p.derive, periode: terrain.date, licence: terrain.licence.nom, attribution: terrain.attribution }];
  return { ...ferme(VISIBILITE.analyse, ""), methode: VISIBILITE.methode, portee: { genre: "point", lon: point.lon, lat: point.lat }, rubriques: [
    rubrique("ciel-visible", ciel.valeur ? ciel.valeur.fraction * 100 : null, "%", sources, ciel.etat === "non évalué" ? ciel.motif : ""),
    rubrique("aire-visible", isoviste.valeur ? isoviste.valeur.aireM2 : null, "m²", sources, isoviste.etat === "non évalué" ? isoviste.motif : ""),
    rubrique("portee-visibilite", p.porteeM, "m", sources, ""),
  ] };
}

export const visibilite: Producteur = { ...VISIBILITE, lire };
