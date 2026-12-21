/**
 * E-16 : attente réelle d'une condition asynchrone évaluée dans la page.
 *
 * `page.waitForFunction(async …)` n'attend pas : Playwright teste la valeur rendue par la fonction, et une promesse est
 * toujours « vraie ». La condition passe donc au premier essai, avant que l'état attendu n'existe (intermittent de
 * balises-scenes). Ici, la fonction est évaluée par `page.evaluate`, qui attend sa promesse, puis réessayée jusqu'au
 * délai. Une erreur d'évaluation (page rechargée, réponse pas encore prête) compte comme « pas encore ».
 *
 * Rend `true` dès que la condition est vraie ; lève une erreur au délai, avec la dernière erreur vue.
 */
export async function attendreDansLaPage(page, condition, arg, { timeout = 30_000, intervalle = 250 } = {}) {
  const fin = Date.now() + timeout;
  let derniere = null;
  for (;;) {
    try {
      if (await page.evaluate(condition, arg)) return true;
      derniere = null;
    } catch (e) {
      derniere = e;
    }
    if (Date.now() >= fin) throw new Error(`condition non remplie après ${timeout} ms${derniere ? ` (dernière erreur : ${derniere.message})` : ""}`);
    await new Promise((r) => setTimeout(r, intervalle));
  }
}
