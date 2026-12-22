import { useEffect, useRef, type ReactNode } from "react";
import { MESSAGES_PERSISTANCE as P } from "./messages";

/** État « annulé » d'un calcul. Le bouton d'annulation vient de disparaître : le message reçoit le focus à sa place. */
export function CalculAnnule({ children }: { children?: ReactNode }) {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => message.current?.focus({ preventScroll: true }), []);
  return <p ref={message} role="status" tabIndex={-1}>{children}<span>{P.calculAnnule}</span></p>;
}
