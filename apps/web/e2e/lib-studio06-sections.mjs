// Studio 06 · sections pliables : les sections des onglets sont pliées par défaut. Les recettes qui éprouvent le
// contenu des onglets (saisie, enregistrement, comparaison, publication) les ouvrent toutes, comme le ferait la
// personne avant d'agir ; aucune de leurs assertions ne change. Le pliage lui-même (pliées par défaut, résumés,
// style bloquant, champ en erreur ouvert et pointé) est éprouvé par studio06-sections.mjs, qui n'utilise pas ceci.
// Seules les sections des panneaux d'onglets sont ouvertes : la révision consultée garde ses sections pliées.

/** Ouvre, dans chaque page du contexte, toute section pliable d'un panneau d'onglet dès qu'elle paraît. */
export async function ouvrirSectionsStudio06(contexte) {
  await contexte.addInitScript(() => {
    const ouvrir = () => {
      for (const d of document.querySelectorAll('[role="tabpanel"] details.as-section-pliee:not([open])')) d.open = true;
    };
    new MutationObserver(ouvrir).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  });
}
