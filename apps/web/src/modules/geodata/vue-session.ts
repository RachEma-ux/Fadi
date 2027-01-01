/**
 * Dernière vue de la carte, gardée par la session de l'onglet (D-GD-61) : rechargement et retour arrière la reprennent,
 * l'adresse et l'historique ne la montrent pas. `geodata.vues` est effacée avec les données du compte
 * (`lib/purge-stockage-compte.ts`). Stockage refusé par le navigateur : rien n'est gardé, la carte s'ouvre sur sa vue
 * enregistrée.
 */
import { CLE_ETAT_VUE, CLE_VUES_SESSION, garderVue, numeroVue, vueDeSession, type Camera } from "@parcours/geodata-model";

/** Garde la vue de cette page et réécrit son adresse, sans ajouter d'entrée à l'historique. */
export function garderVuePage(adresse: string, vue: { carteId: string | null; camera: Camera } | null): void {
  const { history, location, sessionStorage } = window;
  let etat: unknown = history.state;
  if (vue) {
    const numero = numeroVue(etat) ?? crypto.randomUUID();
    if (numeroVue(etat) === null) etat = { ...(etat as object | null), [CLE_ETAT_VUE]: numero };
    try { sessionStorage.setItem(CLE_VUES_SESSION, garderVue(sessionStorage.getItem(CLE_VUES_SESSION), numero, vue.carteId, vue.camera)); } catch { /* stockage refusé */ }
  }
  if (etat !== history.state || `${location.pathname}${location.search}${location.hash}` !== adresse) history.replaceState(etat, "", adresse);
}

/** Numéro de la page d'historique courante, null tant que Fadi ne lui a gardé aucune vue. */
export const numeroPageCourante = (): string | null => numeroVue(window.history.state);

/**
 * « Précédent » ou « Suivant » pas encore traité : le navigateur a déjà changé de page d'historique (adresse et état), mais
 * l'évènement `popstate` n'est pas encore arrivé. La vue à l'écran est encore celle de la page quittée : l'écrire maintenant
 * remplacerait l'adresse et la caméra gardée de la page retrouvée (zone et indicateur du lien quitté gardés, 31.12.2026).
 */
export function changementDePageEnAttente(pageAffichee: string | null): boolean {
  const courante = numeroPageCourante();
  return pageAffichee !== null && courante !== null && courante !== pageAffichee;
}

/** Fadi a-t-il déjà gardé une vue pour cette page d'historique ? Non pour un lien qui vient d'être collé. */
export const pageGardee = () => numeroVue(window.history.state) !== null;

export function lireVuePage(carteId: string | null): Camera | null {
  try { return vueDeSession(window.sessionStorage.getItem(CLE_VUES_SESSION), numeroVue(window.history.state), carteId); } catch { return null; }
}
