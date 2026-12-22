import { useSyncExternalStore } from "react";
import { accord } from "@parcours/atelier-model";
import { retourMiseDeCote } from "./mise-de-cote";

/** Dit, une fois la personne reconnectée, ce que l'expiration de sa session avait laissé de côté (BD-7.4, exception). */
export function AvisMiseDeCote() {
  const r = useSyncExternalStore(retourMiseDeCote.subscribe, retourMiseDeCote.get);
  if (!r) return null;
  return (
    <div className="h7-toast avis-mise-de-cote" role="status" data-mise-de-cote>
      <p>Votre session avait expiré. Retrouvé sur cet appareil, pas encore enregistré dans votre compte :</p>
      <ul>
        {r.dessins > 0 && <li>{`${accord(r.dessins, "dessin")} de la Planche`}</li>}
        {r.modifications > 0 && <li>{`${accord(r.modifications, "modification")} de l'Atelier`}</li>}
        {r.champs > 0 && <li>{`${accord(r.champs, "champ")} du Parcours`}</li>}
        {r.cadrages > 0 && <li>{`${accord(r.cadrages, "cadrage")} de Studio 05`}</li>}
      </ul>
      <p>Rouvrez ce contenu pour l’enregistrer.</p>
      <button type="button" className="ghost" onClick={() => retourMiseDeCote.poser(null)}>Fermer</button>
    </div>
  );
}
