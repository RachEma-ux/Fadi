/**
 * PLA-517 : forme d'une zone à une révision donnée.
 *
 * La forme courante vaut depuis `revision_geometrie` (0183 : un renommage ne la change pas) ; avant, elle est lue dans
 * `geodata_zones_formes` (0187), où elle n'est gardée que si un diagramme la cite. `$1` zone, `$2` espace, `$3`
 * révision : une zone d'un autre espace ou archivée ne rend aucune ligne, comme une forme non conservée.
 */
export const SQL_FORME_ZONE = `WITH z AS (
    SELECT id, revision, coalesce(revision_geometrie, revision) AS depuis, geom, geometrie_reparee FROM geodata_zones
    WHERE id = $1 AND espace_id = $2 AND nature = 'zone' AND etat = 'active' AND crs = 'EPSG:4326')
  SELECT geom, geometrie_reparee FROM z WHERE $3::int BETWEEN depuis AND revision
  UNION ALL
  SELECT f.geom, f.geometrie_reparee FROM geodata_zones_formes f JOIN z ON f.zone_id = z.id
  WHERE $3::int < z.depuis AND $3::int BETWEEN f.revision_debut AND f.revision_fin`;
