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

/**
 * Relevé de la mise en page autour de l'aperçu (E-16, diagnostic du décalage de ~21,6 px vu en CI seulement) : pour
 * l'aperçu et chacun de ses ancêtres, position haute et défilement ; pour chaque frère qui le précède, sa hauteur. Sert
 * à nommer, dans le message d'échec, l'élément apparu ou le défilement qui a déplacé l'aperçu.
 */
const releveMiseEnPage = (img) => {
  const nom = (n) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}${[...n.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `[${a.name}${a.value ? `=${a.value.slice(0, 24)}` : ""}]`).join("")}${typeof n.className === "string" && n.className ? `.${n.className.trim().split(/\s+/).slice(0, 2).join(".")}` : ""}`;
  const releve = {};
  for (let n = img, rang = 0; n && n.nodeType === 1; n = n.parentElement, rang++) {
    releve[`ancetre ${rang} ${nom(n)}`] = `haut ${Math.round(n.getBoundingClientRect().top * 10) / 10} defile ${n.scrollTop}`;
    for (let f = n.previousElementSibling; f; f = f.previousElementSibling) releve[`frere ${rang} ${nom(f)}`] = `hauteur ${Math.round(f.getBoundingClientRect().height * 10) / 10}`;
  }
  releve.fenetre = `defile ${window.scrollY}`;
  return releve;
};

const differencesMiseEnPage = (avant = {}, apres = {}) => {
  const cles = new Set([...Object.keys(avant), ...Object.keys(apres)]);
  return [...cles].filter((c) => avant[c] !== apres[c] && !c.startsWith("ancetre 0 ")).map((c) => `${c} : ${avant[c] ?? "absent"} → ${apres[c] ?? "absent"}`).slice(0, 12);
};

/** Clic sur l'aperçu à un point de la feuille en millimètres (feuille de `largeur` × `hauteur` mm). */
export const cliquerApercu = async (page, img, x, y, largeur, hauteur) => {
  const ib = await boiteApercuStable(page, img);
  // Boîte de l'aperçu relevée au moment même où le clic arrive (écouteur posé avant le geste) : un aperçu déplacé
  // entre la mesure et le clic fausse le point reçu ; le dire ici plutôt que par une mesure fausse plus loin.
  await img.evaluate((el, releve) => {
    window.__releveMiseEnPage = new Function(`return (${releve})`)();
    window.__miseEnPageAvant = window.__releveMiseEnPage(el);
    window.__boiteAuClic = null;
    el.addEventListener("click", (e) => { const r = el.getBoundingClientRect(); window.__boiteAuClic = { x: r.left, y: r.top, width: r.width, height: r.height, pointX: e.clientX - r.left, pointY: e.clientY - r.top, miseEnPage: window.__releveMiseEnPage(el) }; }, { capture: true, once: true });
  }, releveMiseEnPage.toString());
  const vise = { x: (x / largeur) * ib.width, y: (y / hauteur) * ib.height };
  await img.click({ position: vise });
  const auClic = await page.evaluate(() => window.__boiteAuClic);
  // Ce qui compte est le point reçu DANS l'image : Playwright relit la boîte de l'élément au moment du geste, donc un
  // aperçu seulement déplacé (même taille) reçoit quand même le bon point. Une translation seule ne fait plus échouer
  // la recette (main, #770 : décalage de 21,6 px sans changement de taille ni de point reçu).
  if (auClic && (Math.abs(auClic.width - ib.width) > 0.5 || Math.abs(auClic.height - ib.height) > 0.5
    || Math.abs(auClic.pointX - vise.x) > 1 || Math.abs(auClic.pointY - vise.y) > 1)) {
    const avant = await page.evaluate(() => window.__miseEnPageAvant);
    throw new Error(`aperçu de feuille : clic reçu ailleurs que visé (${JSON.stringify(vise)} → ${JSON.stringify({ x: auClic.pointX, y: auClic.pointY })}) ; boîte ${JSON.stringify(ib)} → ${JSON.stringify({ x: auClic.x, y: auClic.y, width: auClic.width, height: auClic.height })} ; changements de mise en page : ${JSON.stringify(differencesMiseEnPage(avant, auClic.miseEnPage))}`);
  }
};
