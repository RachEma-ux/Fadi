// Sections pliées de Studio 05 (règle du 22.12.2026 : toute section de carte est pliable, pliée par défaut, avec un
// résumé d'une ligne). Les recettes qui agissent dans une section l'ouvrent d'abord.

/** Ouvre une section pliée (details) avant d'y agir ; sans effet si elle l'est déjà. */
export async function ouvrirSection(section) {
  await section.waitFor();
  if (!await section.evaluate((d) => d.open)) await section.locator(":scope > summary").click();
}

/**
 * Pour une recette qui parcourt de nombreux écrans : chaque section désignée est ouverte dès son apparition, comme si la
 * personne l'ouvrait avant d'agir. Une section refermée ensuite par la recette n'est pas rouverte.
 */
export async function ouvrirAuPassage(page, selecteur) {
  await page.addInitScript((selecteur) => {
    const ouvrir = (racine) => {
      const liste = racine.matches?.(selecteur) ? [racine] : [...(racine.querySelectorAll?.(selecteur) ?? [])];
      for (const d of liste) if (!d.dataset.recetteOuverte) { d.dataset.recetteOuverte = ""; d.open = true; }
    };
    new MutationObserver((mutations) => {
      for (const m of mutations) for (const n of m.addedNodes) if (n.nodeType === 1) ouvrir(n);
    }).observe(document, { childList: true, subtree: true });
  }, selecteur);
}

/** Sections de travail de Studio 05 ouvertes au passage par les recettes qui y agissent (hors Livrer, ouvert à la main). */
export const SECTIONS_ETAPES = "details[data-cadrer-section], details[data-donnees-section], details[data-analyser-section], details[data-presenter-section]";

/** Liste des familles d'Analyser, section ouverte d'abord (sur écran étroit, un choix la replie). */
export async function listeFamilles(racine) {
  await ouvrirSection(racine.locator('details[data-analyser-section="familles"]'));
  return racine.locator("#as-liste-familles");
}
