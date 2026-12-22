/**
 * Synchronisation de la Planche au repos, avant un rechargement de page dans une recette.
 *
 * Chaque dessin est d'abord écrit dans ce navigateur, puis envoyé au serveur (lot 7) ; la version acceptée par le
 * serveur est notée dans ce navigateur avant que l'état « enregistre » ne soit annoncé. Recharger pendant un envoi
 * perd cette note : au rechargement, le dessin repart sur une version périmée et le serveur répond par un conflit
 * (dialogue « planche-serveur-conflit », qui recouvre la page), sauf s'il porte exactement un dessin de cet onglet, que
 * la page reconnaît alors (22.12.2026, éprouvé par planche-serveur.mjs). Une recette ne s'y fie pas : on attend donc l'état observable de la Planche :
 * dessin écrit ici (`data-sauvegarde`) ET aucun envoi en cours ni en attente (`data-serveur` : « enregistre », ou
 * « inconnu » quand rien n'a été envoyé depuis l'ouverture de la page), sans délai fixe. Un conflit ou un refus n'est
 * pas un repos : l'attente échoue et la recette le dit.
 */
export async function attendreSynchroAuRepos(page, { timeout = 30_000, envoiAccepte = false } = {}) {
  // L'élément d'état porte `data-sauvegarde` ; le panneau des versions porte aussi `data-planche-brouillon`, sans lui.
  // `envoiAccepte` : la page a forcément envoyé son dessin (ouverture d'une Planche, avant de semer un brouillon) ;
  // « inconnu » n'est alors pas un repos, car l'envoi peut être sur le point de partir (« envoi » n'est annoncé
  // qu'après la lecture des versions connues).
  await page.waitForFunction((accepte) => {
    const etat = document.querySelector("[data-planche-brouillon][data-sauvegarde]");
    const serveur = etat?.getAttribute("data-serveur") ?? "";
    return etat?.getAttribute("data-sauvegarde") === "enregistre" && (serveur === "enregistre" || (!accepte && serveur === "inconnu"));
  }, envoiAccepte, { timeout });
}
