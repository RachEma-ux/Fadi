/**
 * Approuver une publication Studio : la carte demande au serveur si l'auteur approuve sa propre publication. Tant que la
 * réponse n'est pas là, « Confirmer » est indisponible et la case à cocher n'existe pas encore. Une recette qui regarde
 * la case trop tôt la croit inutile, puis attend un bouton qui ne s'ouvrira jamais. On attend donc que la carte ait
 * choisi : la case est là, ou « Confirmer » est disponible. La recette regarde et coche ensuite elle-même la case.
 */
export async function attendreAutoControle(carte, auto) {
  await auto.or(carte.locator(".studio-publication-confirmer button:enabled", { hasText: /^Confirmer$/ })).first().waitFor();
}
