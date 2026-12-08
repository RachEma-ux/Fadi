/** Profil des attributs exposés d'une couche GeoData qualifiée, lus sur la géométrie de référence. */
export type FamilleContrainte = "eau-risques" | "regles";
export function dateCivile(valeur: unknown): valeur is string {
  if (typeof valeur !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false;
  const d = new Date(valeur + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === valeur;
}

export function lireConstat(p: Record<string, unknown>, famille: FamilleContrainte, date: string) {
  const { studio05_nature: nature, document, repere_document: repere, constat, juridiction,
    debut_validite: debut, fin_validite: fin, scenario_source: scenario, non_compensable: dure } = p;
  const requis = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
  if ((famille === "regles" ? nature !== "clause" : nature !== "risque" && nature !== "eau") ||
    !requis(document) || !requis(repere) || !requis(constat) || !requis(juridiction) ||
    !dateCivile(date) || !dateCivile(debut) || debut > date ||
    (fin != null && (!dateCivile(fin) || fin < date)) ||
    (famille === "eau-risques" && !requis(scenario)) ||
    (dure !== undefined && typeof dure !== "boolean")) return null;
  return { nature, document, repere, constat, juridiction, debut, fin: fin ?? null,
    scenario: requis(scenario) ? scenario : null, nonCompensable: dure ?? null };
}

export const sqlContraintesSite = (versionConsultable: string) => `SELECT z.revision, v.id AS version, v.attribution, v.licence, v.source_id AS source,
    COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.code) FROM (
      SELECT o.code, (SELECT jsonb_object_agg(k.key,k.value) FROM jsonb_each(o.proprietes) k
        WHERE c.proprietes_exposees ? k.key) AS p
      FROM geodata_objets o WHERE o.couche_id=c.id AND o.proprietes->>'studio05_nature'=ANY($5::text[])
        AND c.proprietes_exposees ? 'studio05_nature' AND z.revision=$4 AND ST_Dimension(o.geom)=2
        AND ST_Intersects(o.geom,z.geom) AND ST_Relate(o.geom,z.geom,'2********')
      ORDER BY o.code LIMIT 501) h), '[]'::jsonb) AS objets
    FROM geodata_zones z JOIN geodata_couches c ON c.id=$3 JOIN geodata_versions v ON v.id=c.version_id
    WHERE z.id=$2 AND z.espace_id=$1 AND z.etat='active' AND z.nature='zone'
      AND ${versionConsultable} AND v.droits->>'calcul'='autorise' AND v.droits->>'consultation'='autorise'
      AND v.qualification='qualifiee' AND NOT v.synthetique`;
