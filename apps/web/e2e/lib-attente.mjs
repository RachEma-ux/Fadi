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
  const fin = performance.now() + timeout;
  let derniere = null;
  for (;;) {
    const restant = fin - performance.now();
    if (restant <= 0) break;
    let minuterie;
    try {
      // Une évaluation suspendue ne doit pas retenir la recette au-delà du budget.
      const expiration = new Promise((resolve) => {
        minuterie = setTimeout(resolve, Math.ceil(restant), false);
      });
      const satisfaite = await Promise.race([page.evaluate(condition, arg), expiration]);
      // Le résultat peut arriver après l’échéance avant que la minuterie ne soit exécutée.
      if (performance.now() >= fin) break;
      if (satisfaite) return true;
      derniere = null;
    } catch (e) {
      derniere = e;
    } finally {
      clearTimeout(minuterie);
    }
    const pause = Math.min(intervalle, fin - performance.now());
    if (pause > 0) await new Promise((resolve) => setTimeout(resolve, pause));
  }
  throw new Error(`condition non remplie après ${timeout} ms${derniere ? ` (dernière erreur : ${derniere.message})` : ""}`);
}
