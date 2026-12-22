import type { Executeur } from "./geodata/acces.js";

export interface ZoneCitee { id: string; revision: number }

/** Révision de zone utilisable dans une requête : un entier strictement positif de PostgreSQL. */
export const revisionDeZone = (revision: number): boolean => Number.isInteger(revision) && revision > 0 && revision < 2 ** 31;

/**
 * Copie, avec la comparaison qui les cite, les contours des variantes encore à la révision citée. Une zone révisée depuis
 * garde la copie déjà faite ou n'en a pas : rien n'est reconstitué. Le verrou de partage fait attendre un archivage en
 * cours : une zone archivée entre-temps n'est pas copiée. La zone d'étude n'est pas copiée : révisée, elle rend déjà tout le
 * contexte de l'étude indisponible, comparaison comprise.
 */
export async function conserverContours(ex: Executeur, utilisateur: string, etudeId: string, zones: readonly ZoneCitee[]): Promise<void> {
  const citees = zones.filter(({ revision }) => revisionDeZone(revision));
  if (!citees.length) return;
  await ex.query(`
    INSERT INTO studio05_contours (etude_id, zone_id, revision, geom)
    SELECT $1, z.id, z.revision, z.geom
      FROM geodata_zones z JOIN geodata_espaces e ON e.id = z.espace_id
     WHERE (z.id, z.revision) IN (SELECT * FROM unnest($3::text[], $4::integer[]))
       AND e.proprietaire_id = $2 AND e.type = 'personnel' AND e.etat = 'actif' AND z.nature = 'zone' AND z.etat = 'active'
     ORDER BY z.id FOR SHARE OF z
    ON CONFLICT DO NOTHING`,
  [etudeId, utilisateur, citees.map(({ id }) => id), citees.map(({ revision }) => revision)]);
}
