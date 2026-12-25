import { libelleRaccourci } from "../planche2d/raccourcis";

/** Texte d'une touche ou d'une combinaison dans un `kbd` ; Entrée porte l'icône de retour. */
export function Touches({ raccourci }: { raccourci: string }) {
  return <>
    {libelleRaccourci(raccourci)}
    {raccourci.split("+").includes("Enter") && <svg className="studio-touche-entree" width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M20 5v8H5M9 9l-4 4 4 4" /></svg>}
  </>;
}
