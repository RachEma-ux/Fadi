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
