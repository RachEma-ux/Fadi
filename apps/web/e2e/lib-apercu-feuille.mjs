// Aperçu de feuille Planche ([data-planche-feuille-apercu]) : image SVG recalculée à chaque rendu (largeur 100 %,
// hauteur auto). Une boîte lue avant le décodage de la nouvelle image a une hauteur fausse et place les clics à côté
// (E-16, #755 puis main 9755fa7). Une ligne ajoutée au-dessus de l'aperçu le déplace aussi pendant le clic (#770). La
// boîte se mesure donc juste avant chaque clic, l'aperçu amené à l'écran, l'image décodée, conforme au rapport de
// l'image, et immobile (src, taille et position) pendant CALME_MS.

const SELECTEUR = "[data-planche-feuille-apercu]";

/** Durée pendant laquelle l'aperçu doit rester immobile avant une mesure (ms). */
const CALME_MS = 400;

/**
 * Boîte de l'aperçu, mesurée une fois l'image décodée et immobile : même `src`, même taille et même position dans la
 * fenêtre pendant CALME_MS (E-16, #770). Une ligne ajoutée au-dessus de l'aperçu (liste, message) le décale de ~21,6 px,
 * soit 0,88 m au 1:50 sur une feuille A3 : un clic lancé pendant ce décalage tombe à côté du point visé.
 */
export const boiteApercuStable = async (page, img) => {
  await img.scrollIntoViewIfNeeded();
  await page.waitForFunction(({ selecteur, calme }) => new Promise((resolve) => {
    const lire = () => {
      const el = document.querySelector(selecteur);
      if (!el || !el.complete || el.naturalWidth === 0) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || Math.abs(r.width / r.height - el.naturalWidth / el.naturalHeight) >= 0.01) return null;
      return `${el.src.length}:${el.src.slice(-64)}|${r.left},${r.top},${r.width},${r.height}`;
    };
    const debut = lire();
    if (!debut) return resolve(false);
    const t0 = performance.now();
    const suivre = () => {
      if (lire() !== debut) return resolve(false);
      if (performance.now() - t0 >= calme) return resolve(true);
      requestAnimationFrame(suivre);
    };
    requestAnimationFrame(suivre);
  }), { selecteur: SELECTEUR, calme: CALME_MS });
  return img.boundingBox();
};

/** Clic sur l'aperçu à un point de la feuille en millimètres (feuille de `largeur` × `hauteur` mm). */
export const cliquerApercu = async (page, img, x, y, largeur, hauteur) => {
  const ib = await boiteApercuStable(page, img);
  // Boîte de l'aperçu relevée au moment même où le clic arrive (écouteur posé avant le geste) : un aperçu déplacé
  // entre la mesure et le clic fausse le point reçu ; le dire ici plutôt que par une mesure fausse plus loin.
  await img.evaluate((el) => {
    window.__boiteAuClic = null;
    el.addEventListener("click", () => { const r = el.getBoundingClientRect(); window.__boiteAuClic = { x: r.left, y: r.top, width: r.width, height: r.height }; }, { capture: true, once: true });
  });
  await img.click({ position: { x: (x / largeur) * ib.width, y: (y / hauteur) * ib.height } });
  const auClic = await page.evaluate(() => window.__boiteAuClic);
  if (auClic && (Math.abs(auClic.y - ib.y) > 0.5 || Math.abs(auClic.x - ib.x) > 0.5 || Math.abs(auClic.height - ib.height) > 0.5)) {
    throw new Error(`aperçu de feuille déplacé entre la mesure et le clic : ${JSON.stringify(ib)} → ${JSON.stringify(auClic)}`);
  }
};
