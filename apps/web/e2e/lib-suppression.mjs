/** Suppression confirmée d'un projet par l'API : lit le contrôle, puis renvoie le code et l'empreinte lus. `appel(méthode, chemin, corps)`. */
export async function supprimerProjet(appel, id) {
  const [projet, controle] = [await appel("GET", `/projects/${id}`), await appel("GET", `/projects/${id}/suppression`)];
  return appel("DELETE", `/projects/${id}`, { code: projet.body?.code, empreinte: controle.body?.empreinte });
}
