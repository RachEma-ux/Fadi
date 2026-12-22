import { useEffect, useRef, type RefObject } from "react";

/**
 * Accès au clavier d'un panneau flottant : le focus entre dans le panneau à l'ouverture, donc Échap et Tab y agissent ; à
 * la fermeture il revient à l'élément qui l'a ouvert, sinon au premier `repli` présent. Un focus déjà parti ailleurs (autre
 * panneau ouvert) n'est jamais repris. Le panneau porte `tabIndex={-1}`.
 */
export function useFocusPanneau<T extends HTMLElement>(repli: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const panneau = ref.current;
    if (!panneau) return;
    const doc = panneau.ownerDocument;
    const avant = doc.activeElement instanceof HTMLElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    if (!panneau.contains(doc.activeElement)) panneau.focus({ preventScroll: true });
    return () => {
      const actif = doc.activeElement;
      if (actif && actif !== doc.body && !panneau.contains(actif)) return;
      const retour = avant?.isConnected && !panneau.contains(avant) ? avant : doc.querySelector<HTMLElement>(repli);
      retour?.focus({ preventScroll: true });
    };
  }, [repli]);
  return ref;
}
