// Aperçu de feuille Planche ([data-planche-feuille-apercu]) : image SVG recalculée à chaque rendu (largeur 100 %,
// hauteur auto). Une boîte lue avant le décodage de la nouvelle image a une hauteur fausse et place les clics à côté
// (E-16, #755 puis main 9755fa7). La boîte se mesure donc juste avant chaque clic, une fois l'image décodée, sa taille
// identique sur deux images d'animation et conforme au rapport de l'image.

const SELECTEUR = "[data-planche-feuille-apercu]";

/** Boîte de l'aperçu, mesurée une fois l'image décodée et sa taille stable. */
export const boiteApercuStable = async (page, img) => {
  await page.waitForFunction((selecteur) => new Promise((resolve) => {
    const el = document.querySelector(selecteur);
    if (!el || !el.complete || el.naturalWidth === 0) return resolve(false);
    const r1 = el.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const r2 = el.getBoundingClientRect();
      resolve(r2.width > 0 && r1.width === r2.width && r1.height === r2.height && Math.abs(r2.width / r2.height - el.naturalWidth / el.naturalHeight) < 0.01);
    }));
  }), SELECTEUR);
  return img.boundingBox();
};

/** Clic sur l'aperçu à un point de la feuille en millimètres (feuille de `largeur` × `hauteur` mm). */
export const cliquerApercu = async (page, img, x, y, largeur, hauteur) => {
  const ib = await boiteApercuStable(page, img);
  await img.click({ position: { x: (x / largeur) * ib.width, y: (y / hauteur) * ib.height } });
};
