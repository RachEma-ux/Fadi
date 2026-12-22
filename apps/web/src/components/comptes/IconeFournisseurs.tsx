import { ICONES_FOURNISSEURS, type IconeFournisseur } from "./icones-fournisseurs";

/** Icône Tabler (outline) de l'écran « Fournisseurs de cartes », couleur héritée du texte. */
export function IconeFournisseurs({ nom, taille = 16 }: { nom: IconeFournisseur; taille?: number }) {
  return (
    <svg className="admin-icon" data-icone-fournisseurs={nom} aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={taille} height={taille}
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {ICONES_FOURNISSEURS[nom].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
