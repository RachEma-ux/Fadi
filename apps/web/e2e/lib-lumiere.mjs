/**
 * Lumière des pièces (X-357) : retient les fils du calcul dans la page, pour voir sa progression et l'annuler à coup sûr,
 * quelle que soit la vitesse de la machine. À poser avant d'ouvrir la page ; `liberer` laisse les fils suivants travailler.
 */
export async function retenirLumiere(context) {
  await context.addInitScript(() => {
    const Fil = window.Worker;
    window.fadiLumiereRetenue = true;
    window.Worker = class extends Fil {
      constructor(adresse, options) {
        super(adresse, options);
        if (options?.name === "fadi-lumiere" && window.fadiLumiereRetenue) this.postMessage = () => undefined;
      }
    };
  });
}
export const libererLumiere = (page) => page.evaluate(() => void (window.fadiLumiereRetenue = false));
