/**
 * Confirmation en ligne d'un geste qui supprime (Recalculer le plan de vol, Révoquer un lien). « Annuler » est le bouton
 * mis en avant et prend le focus, à toutes les largeurs : Entrée ou Échap ne suppriment jamais rien.
 */
import { useEffect, useRef } from "react";
import { t } from "../messages";

export interface ConfirmationPanneauProps {
  readonly texte: string;
  readonly confirmer: string;
  readonly onConfirmer: () => void;
  readonly onAnnuler: () => void;
  /** Texte du bouton qui ne change rien ; « Annuler » par défaut. */
  readonly annuler?: string;
  /** Repère de recette : `data-planche-<nom>-confirmation`, `-confirmer`, `-annuler`. */
  readonly nom: string;
}

export function ConfirmationPanneau({ texte, confirmer, onConfirmer, onAnnuler, annuler, nom }: ConfirmationPanneauProps) {
  const refAnnuler = useRef<HTMLButtonElement>(null);
  useEffect(() => refAnnuler.current?.focus(), []);
  return (
    <div
      className="planche-confirmation"
      role="group"
      aria-label={texte}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        // Dans une fenêtre modale, la touche fermerait aussi la fenêtre.
        e.preventDefault();
        onAnnuler();
      }}
      {...{ [`data-planche-${nom}-confirmation`]: "" }}
    >
      <p>{texte}</p>
      <div>
        <button type="button" className="est-danger" onClick={onConfirmer} {...{ [`data-planche-${nom}-confirmer`]: "" }}>
          {confirmer}
        </button>
        <button type="button" className="est-principal" ref={refAnnuler} onClick={onAnnuler} {...{ [`data-planche-${nom}-annuler`]: "" }}>
          {annuler ?? t("planche.vol.recalculer.confirmer.non")}
        </button>
      </div>
    </div>
  );
}
