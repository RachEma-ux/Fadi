/**
 * Sections pliées des panneaux de la Planche : toutes sont pliées à l'ouverture, règle contrôlée par
 * `planche-sections-pliees.mjs`. Une recette qui agit dans ces sections les ouvre d'abord, comme la personne :
 * chaque section est ouverte une fois, quand son panneau paraît, puis laissée à la recette.
 *
 *   const context = await sectionsOuvertes(browser.newContext({ … }));   // ou browser.newPage({ … })
 */
export async function sectionsOuvertes(contexteOuPage) {
  const cible = await contexteOuPage;
  await cible.addInitScript(() => {
    const SECTIONS = "details[data-section-pliable], details[data-terrain-a10]";
    const vues = new WeakSet();
    const ouvrir = () => {
      for (const section of document.querySelectorAll(SECTIONS)) {
        if (vues.has(section)) continue;
        vues.add(section);
        section.open = true;
      }
    };
    new MutationObserver(ouvrir).observe(document, { childList: true, subtree: true });
  });
  return cible;
}
