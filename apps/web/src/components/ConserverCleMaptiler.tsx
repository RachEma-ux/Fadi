import { useId } from "react";
import { IconeFournisseurs } from "./comptes/IconeFournisseurs";

/**
 * Case « Conserver dans le stockage local du navigateur » de la clé MapTiler, avec son avertissement (F5-023) : la clé
 * conservée reste dans le navigateur après une déconnexion, donc à la portée de qui utilise le même poste. L'avis est
 * lu avant de cocher, et relié à la case pour un lecteur d'écran.
 */
export function ConserverCleMaptiler({ id, coche, onChange }: { id?: string; coche: boolean; onChange: (v: boolean) => void }) {
  const avis = useId();
  return (
    <>
      <label className="h7-checkbox">
        <input id={id} type="checkbox" checked={coche} aria-describedby={avis} onChange={(e) => onChange(e.target.checked)} /> Conserver dans le stockage local du navigateur
      </label>
      <p id={avis} className="cle-poste-partage" data-cle-poste-partage>
        <IconeFournisseurs nom="alerte" />
        <span>Poste partagé : ne cochez pas. La clé resterait dans ce navigateur après votre déconnexion, à la portée des autres personnes. Pour l’effacer : Paramètres, « Oublier la clé ».</span>
      </p>
    </>
  );
}
