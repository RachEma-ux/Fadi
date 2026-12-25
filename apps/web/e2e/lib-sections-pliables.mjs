/**
 * Recettes antérieures aux sections pliables de la page d'étape (components/SectionPliable) : chaque section pliée
 * est ouverte une fois, à son apparition, avant que la recette n'agisse ; une section que la recette replie ensuite
 * le reste. Le pli par défaut, les résumés et l'ouverture par la personne sont vérifiés par parcours-sections-pliables.mjs.
 */
export async function ouvrirSectionsPliables(contexte) {
  await contexte.addInitScript(() => {
    const ouvrir = () => {
      for (const b of document.querySelectorAll('[data-section-pliable-bouton][aria-expanded="false"]:not([data-recette-ouverte])')) {
        b.setAttribute("data-recette-ouverte", "");
        b.click();
      }
    };
    new MutationObserver(ouvrir).observe(document, { childList: true, subtree: true });
  });
}
