/**
 * Page Projets : « Nouveau projet » et « Exemples » sont repliés dès que le compte voit un projet, ouverts sinon. Ouvre le
 * volet demandé (« nouveau » ou « exemples ») quand il est replié ; sans projet, il n'y a rien à déplier.
 */
export async function ouvrirVoletProjets(page, volet) {
  const contenu = volet === "exemples" ? ".example-card" : "#project-code";
  await page.waitForSelector(contenu, { state: "attached" });
  const pli = page.locator(`[data-projets-volet="${volet}"]:not([open]) > summary`);
  if (await pli.count()) await pli.click();
  await page.locator(contenu).first().waitFor({ state: "visible" });
}
