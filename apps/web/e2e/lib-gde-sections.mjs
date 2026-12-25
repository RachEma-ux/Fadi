/** Déplie une section du diagramme (pliée par défaut) : revisions, progression, chapitres, calques-visibles, presentation, legende. */
export async function deplierSection(racine, ...noms) {
  for (const nom of noms) {
    const section = racine.locator(`details[data-gd-section="${nom}"]`);
    await section.waitFor();
    if (!await section.evaluate((e) => e.open)) await section.locator(":scope > summary").click();
  }
}
