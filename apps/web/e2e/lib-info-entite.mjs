// Info entité range ses champs en sections pliées. Avant de toucher un champ, la recette déplie sa section, comme la
// personne ; une section ouverte le reste d'un objet à l'autre du même genre.
export async function deplierInfo(page, ...noms) {
  for (const nom of noms) {
    const section = page.locator(`[data-planche-panneau="info-entite"] [data-section-pliable="${nom}"]`).first();
    await section.waitFor();
    if (!(await section.evaluate((e) => e.open))) await section.locator("summary").first().click();
  }
}
