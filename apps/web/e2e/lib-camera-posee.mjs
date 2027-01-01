/** Attentes des recettes 3D sur un état lu dans la page, jamais sur un délai. */

/** Attend que la caméra (celle du lecteur de présentation s'il est ouvert, sinon celle de la Planche) reste la même dix images de suite. */
export async function cameraPosee(page) {
  await page.evaluate(() => { window.__cameraPosee = { vue: null, n: 0 }; });
  await page.waitForFunction(() => {
    const lecteur = document.querySelector("[data-planche-lecteur]"), s = window.__cameraPosee;
    const vue = lecteur ? lecteur.getAttribute("data-planche-lecteur-camera") : JSON.stringify(window.fadiPlanche.camera());
    s.n = vue && vue === s.vue ? s.n + 1 : 0;
    s.vue = vue;
    return s.n >= 10;
  });
}

/** Attend `n` images affichées. */
export const images = (page, n) => page.evaluate((n) => new Promise((ok) => { const suite = (k) => (k ? requestAnimationFrame(() => suite(k - 1)) : ok()); suite(n); }), n);

/** Relit jusqu'à ce que `convient` soit vrai, 20 s au plus ; rend la dernière valeur lue. */
export async function jusqua(page, lire, convient) {
  const fin = Date.now() + 20000;
  let v = await lire();
  while (!convient(v) && Date.now() < fin) {
    await images(page, 5);
    v = await lire();
  }
  return v;
}
