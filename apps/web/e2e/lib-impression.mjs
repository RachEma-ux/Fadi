/**
 * Impression des tableaux de la Planche dans une recette : la vraie fenêtre s'ouvre et se referme, mais son `print()` est
 * remplacé par un relevé du document (Chromium sans écran n'a pas de boîte d'impression), puis « afterprint » est annoncé
 * comme à la fin d'une vraie impression : c'est lui qui referme la fenêtre.
 */

/** À appeler une fois la page chargée, avant le premier clic sur Imprimer. */
export async function releverImpressions(page) {
  await page.evaluate(() => {
    const ouvrir = window.open.bind(window);
    window.__impressions = [];
    window.__impressionBloquee = false;
    window.open = (...a) => {
      if (window.__impressionBloquee) return null;
      const f = ouvrir(...a);
      window.__fenetreImpression = f;
      if (f) {
        f.print = () => {
          const d = f.document;
          const textes = (sel) => [...d.querySelectorAll(sel)].map((r) => [...r.cells].map((c) => c.textContent));
          const pied = d.querySelector("tfoot");
          window.__impressions.push({
            titre: d.title,
            langue: d.documentElement.lang,
            entetes: textes("thead tr")[0],
            lignes: textes("tbody tr"),
            total: textes("tfoot tr")[0] ?? null,
            // « table-footer-group » se répète au bas de chaque page imprimée.
            affichagePied: pied && f.getComputedStyle(pied).display,
          });
          f.dispatchEvent(new f.Event("afterprint"));
        };
      }
      return f;
    };
  });
}

/**
 * Clique le bouton d'impression et rend le document relevé, une fois la fenêtre refermée. L'état se lit dans la page :
 * une fenêtre refermée aussitôt n'est pas toujours annoncée par l'événement « popup » de Playwright.
 */
export async function imprimer(page, bouton) {
  const avant = await page.evaluate(() => window.__impressions.length);
  await bouton.click();
  await page.waitForFunction((n) => window.__impressions.length === n + 1 && window.__fenetreImpression.closed, avant);
  return page.evaluate((n) => window.__impressions[n], avant);
}

export const bloquerImpression = (page, bloquee) => page.evaluate((b) => { window.__impressionBloquee = b; }, bloquee);
