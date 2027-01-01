import { useEffect, useRef } from "react";
import { MESSAGES_PERSISTANCE as P } from "./messages";

/** Calcul en cours : le bouton d'annulation est toujours sous le texte. */
export function CalculEnCours({ texte, annuler }: { texte: string; annuler: () => void }) {
  return (
    <div className="as-calcul-en-cours">
      <p role="status">{texte}</p>
      <button type="button" onClick={annuler}>{P.annulerCalcul}</button>
    </div>
  );
}

/** Calcul annulé. Le bouton d'annulation vient de disparaître : le message reçoit le focus à sa place. */
export function CalculAnnule() {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => message.current?.focus({ preventScroll: true }), []);
  return <p ref={message} role="status" tabIndex={-1}>{P.calculAnnule}</p>;
}
