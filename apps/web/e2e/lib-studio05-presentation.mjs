// L16-5.2 · Aides de recette Studio 05 : changer le mode, la vue ou la palette ne lance aucun calcul.
// Sélection par position (et non par libellé) pour servir en français comme en anglais.

/** Onglet Analyser ouvert : change le mode puis la vue de présentation (en-tête « as-controls »). */
export async function changerModeEtVue(module) {
  const choix = module.locator(".as-analysis .as-controls select");
  await choix.nth(0).selectOption({ index: 0 });
  await choix.nth(1).selectOption({ index: 1 });
  await choix.nth(0).selectOption({ index: 2 });
}

/**
 * Onglet Présenter › Colorgram ouvert : change une couleur libre de la palette (premier champ couleur actif).
 * La page doit servir `/geodata/api/colorgram/palettes`.
 */
export async function changerPalette(colorgram) {
  const champ = colorgram.locator('input[type="color"]:enabled').first();
  await champ.fill((await champ.inputValue()) === "#123456" ? "#654321" : "#123456");
}
