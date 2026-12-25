/**
 * Lecture d'une liste relancée par plusieurs gestes : seule la dernière demandée s'affiche. Une réponse partie avant un
 * geste et arrivée après ne remet pas à l'écran ce que ce geste a changé.
 * Rend `vrai` quand la réponse a été affichée, `faux` quand elle a été dépassée ou a échoué.
 */
export function derniereLecture<T>(lire: () => Promise<T>, afficher: (recu: T) => void, echouer: (e: unknown) => void): () => Promise<boolean> {
  let demande = 0;
  return async () => {
    const n = ++demande;
    try {
      const recu = await lire();
      if (n !== demande) return false;
      afficher(recu);
      return true;
    } catch (e) {
      if (n === demande) echouer(e);
      return false;
    }
  };
}

/** Relit la liste, puis cadre la carte, seulement si la liste relue est affichée. */
export async function relirePuisCadrer(relire: () => Promise<boolean>, cadrer: () => void): Promise<void> {
  if (await relire()) cadrer();
}
