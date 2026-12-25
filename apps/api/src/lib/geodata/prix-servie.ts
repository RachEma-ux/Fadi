/**
 * Condition SQL « cette source du registre des prix peut être servie » (alias `p`) : statut `active` ou `autorisee`,
 * licence et preuve du registre présentes, date du jour (heure suisse) dans la période de la revue des droits. Passé
 * `revue_avant`, plus rien n'est servi ni exporté tant que la revue n'est pas refaite. Seule définition : carte,
 * catalogue, agrégats, cellules et exports la partagent. Toujours vraie ou fausse, jamais NULL.
 */
export const SOURCE_PRIX_SERVIE = (alias: string) =>
  `((${alias}.statut IN ('active', 'autorisee') AND ${alias}.licence IS NOT NULL AND ${alias}.empreinte_registre IS NOT NULL
     AND (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date >= ${alias}.revue_le
     AND (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date < ${alias}.revue_avant) IS TRUE)`;

/**
 * Agrégats publiés consultables, **fail closed** : version commune publiée, consultation autorisée, et fiche déclarée
 * par une source du registre des prix au produit `agregat-publie` qui peut être servie (`SOURCE_PRIX_SERVIE` : statut,
 * licence, preuve et revue des droits) ; aucune source du registre liée à cette fiche n'est suspendue ni à revoir. Une version dont la fiche n'est pas au registre n'est jamais servie comme agrégat.
 */
export const AGREGATS_CONSULTABLES = `
  FROM geodata_prix_agregats_publies a
  JOIN geodata_versions v ON v.id = a.version_id
  JOIN geodata_sources s ON s.id = v.source_id
  JOIN geodata_prix_sources ps ON ps.fiche_geodata = s.cle AND ps.produit = 'agregat-publie' AND ${SOURCE_PRIX_SERVIE("ps")}
 WHERE v.etat = 'publiee' AND v.espace_id IS NULL AND s.espace_id IS NULL AND v.droits->>'consultation' = 'autorise'
   AND NOT EXISTS (SELECT 1 FROM geodata_prix_sources px WHERE px.fiche_geodata = s.cle AND NOT ${SOURCE_PRIX_SERVIE("px")})`;
