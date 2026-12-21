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
