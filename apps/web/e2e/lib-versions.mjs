/**
 * Panneau « Versions et jalons » dans les recettes : les jours, le registre et les variantes sont pliés par défaut
 * (22.12.2026) ; ces aides les ouvrent avant de lire ou de toucher un jalon.
 */
/** Ouvre les sections pliées dont le nom commence par un de `noms` (par défaut : les jours). */
export async function deplierVersions(page, noms = ["jour-"]) {
  await page.evaluate((n) => {
    for (const d of document.querySelectorAll("[data-planche-versions] details[data-section-pliable]")) if (n.some((x) => d.getAttribute("data-section-pliable").startsWith(x))) d.open = true;
  }, noms);
  await page.waitForTimeout(100);
}

/** Choisit le jalon `nom` (son jour ouvert) : ses commandes s'affichent sous sa ligne. Déjà choisi, il le reste. */
export async function choisirJalon(page, nom) {
  await deplierVersions(page);
  const ligne = page.locator("[data-planche-versions-jalon]").filter({ has: page.locator("b", { hasText: nom }) }).first().locator(".planche-versions-ligne");
  if ((await ligne.getAttribute("aria-pressed")) !== "true") await ligne.click();
  await page.waitForTimeout(150);
}

/** Jalons listés, dans l'ordre du panneau : identifiant, nom, empreinte courte. */
export const jalonsAffiches = (page) =>
  page.locator("[data-planche-versions-jalon]").evaluateAll((l) =>
    l.map((x) => ({ id: x.getAttribute("data-planche-versions-jalon"), nom: x.querySelector("b")?.textContent ?? "", empreinte: x.getAttribute("data-planche-versions-jalon-empreinte") })));
