/**
 * Téléphone : options de l'outil (barre ou panneau), fil d'Ariane et isolement flottent au-dessus du volet bas. Leur hauteur varie avec l'outil ;
 * le bouton Agents et la colonne de panneaux s'arrêtent au-dessus d'elles, comme au-dessus du volet, sans passer dessous.
 */
export const BARRES_BASSES = ".planche-options-outil, .planche-f02, .planche-profiles[data-options-pliees], .planche-fil, .planche-isolement";

/** Hauteur prise au-dessus du volet par les barres qui flottent (px), 0 sans barre. */
export function hauteurBarres(hautVolet: number, barres: readonly { readonly top: number; readonly height: number }[]): number {
  return Math.max(0, ...barres.filter((b) => b.height > 0).map((b) => Math.ceil(hautVolet - b.top)));
}

/** Hauteur d'un message qui dépasse au-dessus du volet du téléphone (px) ; 0 au bureau, où le volet n'a pas de boîte. */
export function depassementAvis(volet: { readonly top: number; readonly height: number }, etat: { readonly top: number; readonly height: number }): number {
  return volet.height > 0 && etat.height > 0 ? Math.max(0, Math.ceil(volet.top - etat.top)) : 0;
}

/**
 * Tient la variable `--barres-h` de `racine` à jour. `relever` se rappelle après chaque rendu : il ne mesure rien tant que les
 * barres sont les mêmes ; les tailles se lisent quand elles changent.
 */
export function suivreBarresBasses(racine: HTMLElement, volet: HTMLElement): { readonly relever: () => void; readonly mesurer: () => void; readonly arreter: () => void } {
  let barres: readonly Element[] = [];
  const mesurer = () => {
    const v = volet.getBoundingClientRect();
    // Un message long porte déjà les barres plus haut (`--avis-h`, compté dans `--volet-h`).
    const avis = Number.parseFloat(racine.style.getPropertyValue("--avis-h")) || 0;
    // Au bureau le volet n'a pas de boîte (`display: contents`) : les options sont dans le pied, rien à dégager.
    racine.style.setProperty("--barres-h", `${v.height > 0 ? hauteurBarres(v.top - avis, barres.map((b) => b.getBoundingClientRect())) : 0}px`);
  };
  const o = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mesurer);
  o?.observe(volet);
  const relever = () => {
    const vues = [...racine.querySelectorAll(BARRES_BASSES)];
    if (vues.length === barres.length && vues.every((b, i) => b === barres[i])) return;
    for (const b of barres) if (!vues.includes(b)) o?.unobserve(b);
    for (const b of vues) if (!barres.includes(b)) o?.observe(b);
    barres = vues;
    mesurer();
  };
  relever();
  return { relever, mesurer, arreter: () => o?.disconnect() };
}
