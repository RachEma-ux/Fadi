/**
 * Navigateur dont l'interception des requêtes reste allumée du début à la fin.
 *
 * Playwright allume l'interception de Chromium à la première route posée et l'éteint au retrait de la dernière. Une requête
 * qui part à cet instant peut rester dans le navigateur, sans réponse ni erreur : la page attend sans fin et la recette rougit
 * par moments (gde-p118, 1er janvier 2027 ; page vide : 13 lectures perdues sur 30 000, aucune avec l'interception allumée).
 * Une route sans objet, posée dès l'ouverture de chaque contexte, garde l'interception allumée : poser ou retirer les routes
 * de la recette ne change plus rien dans le navigateur. Elle n'intercepte aucune adresse de l'application.
 * Deux effets à connaître : le cache HTTP du navigateur est coupé (ne pas l'employer dans une recette qui mesure un temps ou un
 * poids), et Playwright répond lui-même à la demande préalable CORS (un refus du serveur à cette étape ne se voit pas ici).
 */
const SANS_OBJET = "https://interception-stable.invalid/**";

export function interceptionStable(navigateur) {
  const creer = navigateur.newContext.bind(navigateur);
  navigateur.newContext = async (options) => {
    const contexte = await creer(options);
    await contexte.route(SANS_OBJET, (route) => route.abort());
    return contexte;
  };
  // Une page ouverte sans contexte en reçoit un par `newContext` ; fermer la page ferme ce contexte, comme d'ordinaire.
  navigateur.newPage = async (options) => {
    const contexte = await navigateur.newContext(options);
    const page = await contexte.newPage();
    page.once("close", () => void contexte.close().catch(() => {}));
    return page;
  };
  return navigateur;
}
