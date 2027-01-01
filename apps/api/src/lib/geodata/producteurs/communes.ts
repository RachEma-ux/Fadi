/**
 * Communes touchées par la zone, sur les contours du recensement publié. Chacune garde sa valeur entière : ni prorata, ni
 * total. Une commune seulement mitoyenne n'est pas touchée.
 */
import { MOTIFS_ABSENCE, estMotifAbsence, type PorteeAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import type { Lecture } from "./contrat.js";

const COMMUNES = "hcp-rgph2024-population-communes";
/** Au-delà, la fiche ne se lit plus : la zone relève d'une carte, pas d'une liste. */
export const COMMUNES_MAX = 20;
export const MOTIFS_COMMUNES = {
  aucune: "Aucune commune du recensement publié ne touche cette zone.",
  tropNombreuses: "Cette zone touche plus de vingt communes. Dessinez une zone plus petite.",
} as const;

export interface Commune { readonly code: string; readonly nom: string; readonly population: number | null; readonly absence: string | null }
export interface CommunesDeLaZone {
  readonly communes: readonly Commune[];
  readonly portee: PorteeAnalyse;
  readonly source: SourceAnalyse;
  readonly epingle: { readonly versionId: string; readonly coucheId: string; readonly indicateurId: string };
}

export async function communesDeLaZone({ ex, zone }: Lecture): Promise<CommunesDeLaZone | string> {
  // Les mêmes conditions d'admission que demographie-lecture, avec des alias fixes.
  const { rows } = await ex.query<{ versionId: string; coucheId: string; indicateurId: string; code: string; commune: string; population: number | null;
    absence: string | null; nom: string; publieeLe: string; empreinte: string; periode: string | null; licence: string; attribution: string }>(`
    WITH edition AS (
      SELECT v.id, v.empreinte, v.licence, v.attribution, v.publiee_le, s.titre FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
      WHERE s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee'
        AND v.qualification = 'qualifiee' AND NOT v.synthetique
        AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'
        AND v.droits->>'stockage' = 'autorise' AND v.controles->>'ok' = 'true'
        AND btrim(v.licence) <> '' AND btrim(v.attribution) <> ''
        AND EXISTS (SELECT 1 FROM geodata_fichiers f WHERE f.retire_le IS NULL
          AND f.empreinte = v.controles->'empreinte'->>'calculee' AND f.role = 'donnees')
        AND s.cle = $1 ORDER BY v.publiee_le DESC, v.id DESC LIMIT 1),
    zone AS MATERIALIZED (SELECT ST_SetSRID(ST_GeomFromGeoJSON($2), 4326) AS geom)
    SELECT e.id AS "versionId", c.id AS "coucheId", i.id AS "indicateurId", o.code, coalesce(o.nom, o.code) AS commune, a.valeur AS population, a.motif_absence AS absence,
      e.titre AS nom, to_char(e.publiee_le AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "publieeLe", e.empreinte, i.periode, e.licence, e.attribution
    FROM edition e JOIN geodata_couches c ON c.version_id = e.id
    JOIN geodata_indicateurs i ON i.couche_id = c.id AND i.titre = 'Population légale' AND i.unite = 'personnes' AND i.nature = 'source'
      AND i.milieu = 'ensemble' AND i.sexe = 'ensemble'
    JOIN zone z ON true
    JOIN geodata_objets o ON o.couche_id = c.id AND o.geom && z.geom AND ST_Relate(o.geom, z.geom, 'T********')
    LEFT JOIN geodata_valeurs a ON a.indicateur_id = i.id AND a.code = o.code
    ORDER BY commune, o.code LIMIT $3`, [COMMUNES, zone.geo, COMMUNES_MAX + 1]);
  const [r] = rows;
  if (!r) return MOTIFS_COMMUNES.aucune;
  if (rows.length > COMMUNES_MAX) return MOTIFS_COMMUNES.tropNombreuses;
  const territoires = rows.map((x) => ({ code: x.code, nom: x.commune }));
  return {
    communes: rows.map((x) => ({ code: x.code, nom: x.commune, population: x.population, absence: x.absence })),
    portee: territoires.length === 1 ? { genre: "territoire", niveau: "commune", ...territoires[0]! } : { genre: "territoires", niveau: "commune", territoires },
    source: { nom: r.nom, edition: null, publieeLe: r.publieeLe, version: r.versionId, empreinte: r.empreinte, periode: r.periode, licence: r.licence, attribution: r.attribution },
    epingle: { versionId: r.versionId, coucheId: r.coucheId, indicateurId: r.indicateurId },
  };
}

export const motifAbsence = (m: string | null): string => MOTIFS_ABSENCE[estMotifAbsence(m) ? m : "non-evaluee"];
