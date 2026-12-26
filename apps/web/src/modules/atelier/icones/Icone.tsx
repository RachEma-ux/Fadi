/** Icône de l'Atelier : SVG au trait, à la couleur du texte, jamais un caractère. Décorative : le nom reste au bouton. */
import { createElement } from "react";
import { ICONES } from "./donnees";
import { ICONES_INTERFACE, ICONES_OUTILS, type IconeInterface } from "./noms";

function Svg({ cle, taille, className }: { cle: string; taille: number; className?: string }) {
  const noeuds = ICONES[cle];
  if (!noeuds) throw new Error(`Icône absente des données générées : ${cle}`);
  return (
    <svg className={className ? `icone-atelier ${className}` : "icone-atelier"} viewBox="0 0 24 24" width={taille} height={taille} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-icone={cle}>
      {noeuds.map(([balise, attributs], i) => createElement(balise, { key: i, ...attributs }))}
    </svg>
  );
}

/** Icône d'un outil de l'Atelier. */
export function IconeOutil({ id, taille = 18 }: { id: string; taille?: number }) {
  return <Svg cle={ICONES_OUTILS[id] ?? `outil sans icône : ${id}`} taille={taille} />;
}

/** Icône de l'interface de l'Atelier. */
export function IconeAtelier({ nom, taille = 18, className }: { nom: IconeInterface; taille?: number; className?: string }) {
  return <Svg cle={ICONES_INTERFACE[nom]} taille={taille} className={className} />;
}
