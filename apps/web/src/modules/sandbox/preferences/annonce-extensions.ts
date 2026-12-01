/**
 * Effet immédiat des extensions d'un onglet à l'autre (écart 4 de l'audit du 28 novembre 2026, maquette validée le même
 * jour) : activer ou désactiver une extension depuis la page latérale « Extensions », ou depuis une Planche, l'annonce
 * aux autres onglets du même navigateur ; une Planche déjà ouverte relit alors le choix du compte et retire ou rend
 * outils, commandes et panneaux, sans recharger. Rien d'autre ne circule que « quelque chose a changé ».
 */
const CANAL = "fadi-extensions";
/** Ce document : une annonce qu'il a faite ne le réveille pas lui-même. */
const ICI = Math.random().toString(36).slice(2);

export function annoncerChangementExtensions(): void {
  try {
    const c = new BroadcastChannel(CANAL);
    c.postMessage({ de: ICI });
    c.close();
  } catch {
    // Navigateur sans BroadcastChannel : les autres onglets appliqueront le choix à leur prochaine ouverture.
  }
}

/** Écoute les annonces des autres onglets ; renvoie de quoi arrêter. */
export function ecouterChangementExtensions(rappel: () => void): () => void {
  try {
    const c = new BroadcastChannel(CANAL);
    c.onmessage = (e: MessageEvent<{ de?: unknown } | null>) => {
      if (e.data?.de !== ICI) rappel();
    };
    return () => c.close();
  } catch {
    return () => undefined;
  }
}
