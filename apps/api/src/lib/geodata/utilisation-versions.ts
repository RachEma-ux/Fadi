import { requete, type Executeur } from "./acces.js";

/**
 * Effet d'un retrait, dit avant le geste : combien de cartes actives et de diagrammes (dernière révision) désignent une
 * version. Des nombres seulement : ces cartes et ces diagrammes sont privés, ni leur nom ni leur propriétaire ne sort.
 */
export interface UtilisationVersion { readonly cartes: number; readonly diagrammes: number }

const SQL = `
  WITH derniers AS (
    SELECT DISTINCT ON (espace_id, auteur_id, id) espace_id, auteur_id, id, definition, feuille
      FROM geodata_diagrammes ORDER BY espace_id, auteur_id, id, revision DESC
  ), citations AS (
    SELECT 'carte' AS genre, c.id AS objet, x.v #>> '{}' AS version_id
      FROM geodata_cartes c CROSS JOIN LATERAL jsonb_path_query(c.composition, '$.couches[*].versionId') AS x(v)
     WHERE c.etat = 'active'
    UNION
    SELECT 'diagramme', jsonb_build_array(d.espace_id, d.auteur_id, d.id)::text, x.v #>> '{}'
      FROM derniers d CROSS JOIN LATERAL jsonb_path_query(jsonb_build_array(d.definition, d.feuille), '$.**.versionId') AS x(v)
  )
  SELECT version_id, count(*) FILTER (WHERE genre = 'carte')::int AS cartes, count(*) FILTER (WHERE genre = 'diagramme')::int AS diagrammes
    FROM citations WHERE version_id = ANY($1::text[]) GROUP BY version_id`;

/** Utilisations de chaque version demandée ; une version que rien ne désigne vaut zéro, elle n'est jamais omise. */
export async function utilisationsDesVersions(ids: readonly string[], ex?: Executeur): Promise<ReadonlyMap<string, UtilisationVersion>> {
  const parId = new Map<string, UtilisationVersion>(ids.map((id) => [id, { cartes: 0, diagrammes: 0 }]));
  if (!ids.length) return parId;
  for (const l of await requete(SQL, [[...new Set(ids)]], ex)) {
    parId.set(String(l["version_id"]), { cartes: Number(l["cartes"]), diagrammes: Number(l["diagrammes"]) });
  }
  return parId;
}
