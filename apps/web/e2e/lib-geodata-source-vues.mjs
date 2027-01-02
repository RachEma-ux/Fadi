/**
 * Vues secondaires du bloc Qualification de Source (GWS-369) : sections pliées, une seule ouverte à la fois.
 * `ouvrirVueSource(racine, "registre" | "publie" | "fournisseurs" | "population")` ouvre la section si elle ne l'est pas déjà ;
 * `"disponibilite"` referme celle qui est ouverte (les données restent toujours affichées).
 */
export async function ouvrirVueSource(racine, vue) {
  const ouverte = racine.locator("details[data-gd-source-vue][open] > summary[data-gd-source-mode]");
  if (vue === "disponibilite") { if (await ouverte.count()) await ouverte.click(); return; }
  if (await racine.locator(`details[data-gd-source-vue="${vue}"][open]`).count()) return;
  await racine.locator(`summary[data-gd-source-mode="${vue}"]`).click();
  await racine.locator(`details[data-gd-source-vue="${vue}"][open]`).waitFor();
}
