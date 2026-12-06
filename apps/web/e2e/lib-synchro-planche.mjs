/**
 * Synchronisation de la Planche au repos, avant un rechargement de page dans une recette.
 *
 * Chaque dessin est d'abord écrit dans ce navigateur, puis envoyé au serveur (lot 7) ; la version acceptée par le
 * serveur est notée dans ce navigateur avant que l'état « enregistre » ne soit annoncé. Recharger pendant un envoi
 * perd cette note : au rechargement, le dessin repart sur une version périmée et le serveur répond par un conflit
 * (dialogue « planche-serveur-conflit », qui recouvre la page). On attend donc l'état observable de la Planche :
 * dessin écrit ici (`data-sauvegarde`) ET aucun envoi en cours ni en attente (`data-serveur` : « enregistre », ou
 * « inconnu » quand rien n'a été envoyé depuis l'ouverture de la page), sans délai fixe. Un conflit ou un refus n'est
 * pas un repos : l'attente échoue et la recette le dit.
 */
export async function attendreSynchroAuRepos(page, { timeout = 30_000 } = {}) {
  await page.waitForFunction(() => {
    const etat = document.querySelector("[data-planche-brouillon]");
    return etat?.getAttribute("data-sauvegarde") === "enregistre" && ["enregistre", "inconnu"].includes(etat.getAttribute("data-serveur") ?? "");
  }, null, { timeout });
}
