/**
 * Paquets d'extension déposés en base par les recettes. `addon_packages` est commune à toute la base : une recette qui
 * retire un paquet à sa fin le retirerait aussi aux recettes encore en cours qui s'en servent. Chaque recette tient donc
 * un verrou consultatif PostgreSQL partagé par paquet ; le retrait attend le verrou exclusif. Les verrous vivent avec la
 * connexion `sql`, qui doit rester ouverte pendant la recette : une recette interrompue les libère.
 */
const FAMILLE = 740_074;

/** À appeler avant de lire ou de déposer les paquets. */
export async function tenirPaquets(sql, ids) {
  for (const id of ids) await sql.query("SELECT pg_advisory_lock_shared($1, hashtext($2))", [FAMILLE, id]);
}

export async function lacherPaquets(sql, ids) {
  for (const id of ids) await sql.query("SELECT pg_advisory_unlock_shared($1, hashtext($2))", [FAMILLE, id]);
}

/** Retire un paquet déjà lâché, une fois les autres recettes finies ; après cinq minutes, l'échec est dit. */
export async function retirerPaquet(sql, id, retirer = () => sql.query("DELETE FROM addon_packages WHERE addon_id = $1", [id])) {
  await sql.query("SET lock_timeout = '5min'");
  await sql.query("SELECT pg_advisory_lock($1, hashtext($2))", [FAMILLE, id]);
  try { await retirer(); } finally { await sql.query("SELECT pg_advisory_unlock($1, hashtext($2))", [FAMILLE, id]); }
}
