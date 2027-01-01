/** Couches publiées qu'une fiche peut mesurer : qualifiées, réelles, autorisées au calcul, lisibles par tous. */
import type { SourceAnalyse } from "@parcours/geodata-model";
import type { Executeur } from "../terrain/services.js";

export interface CoucheMesurable { readonly id: string; readonly couverte: boolean; readonly source: SourceAnalyse }

export interface LigneCouche { id: string; couverte: boolean; nom: string; edition: string | null; publieeLe: Date; version: string; empreinte: string; periode: string | null; licence: string; attribution: string }
export const enCouche = ({ id, couverte, publieeLe, ...preuve }: LigneCouche): CoucheMesurable =>
  ({ id, couverte, source: { ...preuve, publieeLe: publieeLe.toISOString() } });

/** `couverte` : l'emprise couverte, déclarée à la publication, contient toute la zone. Sans déclaration, un vide ne prouve rien. */
export const COLONNES_COUCHE = `c.id, s.titre AS nom, v.libelle AS edition, v.publiee_le AS "publieeLe", v.id AS version, v.empreinte, v.periode, v.licence, v.attribution,
  coalesce(ST_Covers(v.emprise_couverte, z.geom), false) AS couverte`;
const MESURABLE = `v.etat = 'publiee' AND v.publiee_le IS NOT NULL AND v.espace_id IS NULL AND s.espace_id IS NULL AND v.qualification = 'qualifiee' AND NOT v.synthetique
  AND v.droits->>'consultation' = 'autorise' AND v.droits->>'calcul' = 'autorise'`;
const ZONE = "(SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS geom) z";
/** Couches mesurables (`c`, leur version `v`, leur source `s`) devant la zone `z` (`$1`). */
export const SQL_COUCHES_MESURABLES = `FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id JOIN geodata_sources s ON s.id = v.source_id AND ${MESURABLE}
  CROSS JOIN ${ZONE}`;

/** Dernière version mesurable d'une source : une preuve, et toutes ses couches qui touchent la zone. */
export interface SourceMesurable { readonly couches: readonly string[]; readonly couverte: boolean; readonly source: SourceAnalyse }
export interface SousFamille { readonly code: string; readonly nom: string; readonly sources: readonly SourceMesurable[] }

/**
 * Sous-familles demandées du registre, dans son ordre, avec la dernière version mesurable de chaque source rattachée, toutes couches comprises. Une source qui
 * ne touche la zone ni par son emprise ni par celle qu'elle déclare n'en dit rien : son objet le plus proche serait celui d'un autre pays.
 */
export async function couchesParSousFamille(ex: Executeur, geo: string, codes: readonly string[], types: readonly string[]): Promise<SousFamille[]> {
  const { rows } = await ex.query<LigneCouche & { code: string; sousFamille: string; touche: boolean; rang: number }>(`
    SELECT sf.code, sf.nom AS "sousFamille", l.* FROM geodata_registre_sous_familles sf CROSS JOIN ${ZONE}
    LEFT JOIN LATERAL (
      SELECT ${COLONNES_COUCHE}, dense_rank() OVER (PARTITION BY s.id ORDER BY v.publiee_le DESC, v.id DESC)::int AS rang, coalesce(ST_Intersects(c.emprise, z.geom), false) OR coalesce(ST_Intersects(v.emprise_couverte, z.geom), false) AS touche
        FROM geodata_disponibilite_fiches f JOIN geodata_sources s ON s.cle = f.fiche_cle JOIN geodata_versions v ON v.source_id = s.id
        JOIN geodata_couches c ON c.version_id = v.id
       WHERE f.sous_famille = sf.code AND f.retire_le IS NULL AND ${MESURABLE} AND c.type_geometrie = ANY($3::text[])
         AND NOT EXISTS (SELECT 1 FROM geodata_indicateurs i WHERE i.couche_id = c.id)) l ON l.touche AND l.rang = 1
    WHERE sf.code = ANY($2::text[]) AND sf.retire_le IS NULL ORDER BY sf.ordre, sf.code, l.nom, l.version, l.id`, [geo, codes, types]);
  const familles = new Map<string, { code: string; nom: string; sources: { couches: string[]; couverte: boolean; source: SourceAnalyse }[] }>();
  for (const { code, sousFamille, touche, rang: _, ...l } of rows) {
    const f = familles.get(code) ?? { code, nom: sousFamille, sources: [] };
    if (touche) {
      const { id, couverte, source } = enCouche(l), deja = f.sources.find((s) => s.source.version === source.version);
      if (deja) deja.couches.push(id); else f.sources.push({ couches: [id], couverte, source });
    }
    familles.set(code, f);
  }
  return [...familles.values()];
}

/** Dernière couche publiée qui expose une propriété et dont l'emprise couverte déclarée contient la zone. */
export async function coucheExposant(ex: Executeur, geo: string, propriete: string, type: string): Promise<CoucheMesurable | null> {
  const { rows: [l] } = await ex.query<LigneCouche>(`SELECT ${COLONNES_COUCHE} ${SQL_COUCHES_MESURABLES}
    WHERE c.type_geometrie = $3 AND c.proprietes_exposees::jsonb ? $2 AND ST_Covers(v.emprise_couverte, z.geom)
    ORDER BY v.publiee_le DESC, c.id LIMIT 1`, [geo, propriete, type]);
  return l ? enCouche(l) : null;
}
