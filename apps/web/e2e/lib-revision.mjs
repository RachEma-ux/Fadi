/**
 * Attendre qu'un geste de l'Atelier soit enregistré : la révision affichée par la barre doit avoir avancé.
 *
 * « Enregistré · r12 » reste affiché tant que rien n'est parti. Un geste qui passe d'abord par le serveur (annuler,
 * rétablir) ou par un calcul (noyau exact) le laisse donc à l'écran un moment : attendre seulement ce libellé rend la
 * main avant l'enregistrement. Ici, la dernière révision vue est gardée pour chaque page, et l'attente exige une
 * révision plus grande, enregistrée.
 *
 *   await attendreOuvert(page);            // après une ouverture ou un rechargement : note la révision de départ
 *   await geste();
 *   await attendreRevisionSuivante(page);  // la révision suivante est enregistrée
 */
const vues = new WeakMap();

/** Numéro de « Enregistré · r… » s'il dépasse `avant`, sinon faux ; évalué dans la page. */
const enregistreeApres = (avant) => {
  const m = /^Enregistré · r(\d+)/.exec(document.querySelector(".barre-sync")?.textContent ?? "");
  return m && Number(m[1]) > avant ? { revision: Number(m[1]) } : false;
};

async function attendre(page, avant, timeout) {
  const h = await page.waitForFunction(enregistreeApres, avant, { timeout }).catch(async (cause) => {
    const barre = await page.locator(".barre-sync").textContent({ timeout: 1_000 }).catch(() => "barre absente");
    throw new Error(`${avant < 0 ? "aucune révision enregistrée" : `aucune révision enregistrée après r${avant}`} en ${timeout} ms ; la barre dit « ${barre} »`, { cause });
  });
  const { revision } = await h.jsonValue();
  vues.set(page, revision);
  return revision;
}

/** Modèle ouvert et enregistré, quelle que soit sa révision ; à refaire après chaque rechargement. Rend la révision. */
export const attendreOuvert = (page, { timeout = 30_000 } = {}) => attendre(page, -1, timeout);

/** Le geste qui vient d'être fait est enregistré : révision plus grande que la dernière vue sur cette page. La rend. */
export function attendreRevisionSuivante(page, { timeout = 30_000 } = {}) {
  const avant = vues.get(page);
  if (avant === undefined) throw new Error("attendreOuvert(page) doit précéder attendreRevisionSuivante(page)");
  return attendre(page, avant, timeout);
}
