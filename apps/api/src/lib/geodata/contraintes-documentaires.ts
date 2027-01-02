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

/**
 * `constat.motif`, `p`, `empreinte`, et ce que lit `verifierIntegrite` (`preuve`, `nombre`, `incomplet`), pour un objet `o`
 * d'une couche `c` de la version `v`. Seuls les attributs exposés sont lus. L'empreinte couvre ces attributs et la géométrie :
 * elle change dès que la clause change.
 */
export const LIRE_CONSTAT_OBJET = `
  CROSS JOIN (SELECT ARRAY[
    'studio05_nature', 'document', 'repere_document', 'constat', 'juridiction',
    'debut_validite', 'fin_validite', 'scenario_source', 'non_compensable'
  ] AS champs) profil
  CROSS JOIN LATERAL (
    SELECT CASE WHEN o.proprietes->>'fin_validite' IS NOT NULL
      AND NOT (c.proprietes_exposees ? 'fin_validite') THEN 'fin_validite_masquee' END AS motif
  ) validite
  CROSS JOIN LATERAL (
    SELECT validite.motif, CASE WHEN validite.motif IS NULL THEN (
      SELECT jsonb_object_agg(k.key, k.value) FROM jsonb_each(o.proprietes) k
      WHERE c.proprietes_exposees ? k.key AND k.key = ANY(profil.champs)
    ) END AS p
  ) lu
  CROSS JOIN LATERAL (
    SELECT lu.motif, lu.p, v.controles->'integriteDocumentaire'->>o.code AS preuve,
      (SELECT count(*) FROM jsonb_object_keys(o.proprietes)) AS nombre, NOT (o.proprietes ?& profil.champs) AS incomplet,
      encode(sha256(convert_to(lu.p::text, 'UTF8') || ST_AsBinary(o.geom, 'NDR')), 'hex') AS empreinte
  ) constat`;
