/**
 * Panneau « Versions et jalons » dans les recettes : les jours, le registre et les variantes sont pliés par défaut
 * (22.12.2026) ; ces aides les ouvrent avant de lire ou de toucher un jalon.
 */
/** Ouvre, d'un clic sur leur résumé, les sections pliées dont le nom commence par un de `noms` (par défaut : les jours). */
export async function deplierVersions(page, noms = ["jour-"]) {
  for (const n of noms) {
    const sections = page.locator(`[data-planche-versions] details[data-section-pliable^='${n}']`);
    await sections.first().waitFor();
    const fermees = page.locator(`[data-planche-versions] details[data-section-pliable^='${n}']:not([open])`);
    for (let reste = await fermees.count(); reste > 0; reste--) {
      await fermees.first().locator("> summary").click();
      await page.waitForFunction(([x, k]) => document.querySelectorAll(`[data-planche-versions] details[data-section-pliable^='${x}']:not([open])`).length < k, [n, reste]);
    }
  }
}

/** Choisit le jalon `nom` (son jour ouvert) : ses commandes s'affichent sous sa ligne. Déjà choisi, il le reste. */
export async function choisirJalon(page, nom) {
  await deplierVersions(page);
  const jalon = page.locator("[data-planche-versions-jalon]").filter({ has: page.locator("b", { hasText: nom }) }).first();
  const ligne = jalon.locator(".planche-versions-ligne");
  await ligne.waitFor();
  if ((await ligne.getAttribute("aria-pressed")) !== "true") await ligne.click();
  await jalon.locator(".planche-versions-ligne[aria-pressed='true']").waitFor();
}

/** Jalons listés, dans l'ordre du panneau : identifiant, nom, empreinte courte. */
export const jalonsAffiches = (page) =>
  page.locator("[data-planche-versions-jalon]").evaluateAll((l) =>
    l.map((x) => ({ id: x.getAttribute("data-planche-versions-jalon"), nom: x.querySelector("b")?.textContent ?? "", empreinte: x.getAttribute("data-planche-versions-jalon-empreinte") })));
