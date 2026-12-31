/**
 * Retour du clavier après une décision d'administration. Le bouton pressé est désactivé pendant l'envoi, puis disparaît
 * souvent : le navigateur rend alors le focus au début de la page. Le résultat annoncé le reçoit à la place, sauf si la
 * personne est déjà allée ailleurs entre-temps.
 */
import { useEffect, useRef } from "react";

/** Le focus est resté au point du geste (dans le détail) ou s'est perdu (page entière). */
export function focusARendre(actif: Element | null, detail: Element | null): boolean {
  return actif === null || actif === actif.ownerDocument.body || (detail?.contains(actif) ?? false);
}

/** Repère à poser sur l'avis (`tabIndex={-1}`) ; `avis` change à chaque résultat, réussi ou refusé. */
export function useRetourClavier(avis: object | null) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (avis && ref.current && focusARendre(document.activeElement, ref.current.closest("section"))) ref.current.focus();
  }, [avis]);
  return ref;
}
