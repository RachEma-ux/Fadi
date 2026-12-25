import { createContext, type ReactNode } from "react";

/** Bouton posé dans l'avis (« Revenir à l'état d'avant »). */
export interface GesteAvis { readonly libelle: string; readonly faire: () => void }

/** Ce que l'outil Parcelle offre au panneau Harmonie rendu dans sa colonne ; `null` hors de l'outil. */
export interface OutilParcelle {
  /** Enregistre la saisie en cours de l'outil, avant qu'un autre fichier ne prenne sa place. */
  readonly enregistrerSaisie: () => Promise<void>;
  /** Recharge l'outil, sur ce fichier de « Mes parcelles » s'il est donné ; l'avis reste affiché au-dessus, car le panneau est remonté. */
  readonly montrer: (parcelId: string | null, avis: string, geste?: GesteAvis) => void;
  /** Affiche un avis au-dessus de l'outil sans le recharger. */
  readonly dire: (avis: string) => void;
  /** Fenêtre du panneau, rendue par l'outil : elle reste ouverte quand le panneau est remonté. */
  readonly fenetre: (contenu: ReactNode) => void;
}

export const OutilParcelleContexte = createContext<OutilParcelle | null>(null);
