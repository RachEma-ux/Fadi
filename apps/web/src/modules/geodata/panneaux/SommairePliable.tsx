import type { HTMLAttributes, ReactNode, RefAttributes } from "react";
import { IconeTabler } from "./IconeTabler";

/** En-tête commun d'une section pliable (`<details>`) : la flèche de l'application, le titre et un résumé d'une ligne. */
export function SommairePliable(p: { icone?: Parameters<typeof IconeTabler>[0]["nom"]; titre: ReactNode; resume: ReactNode; avant?: ReactNode; attributs?: HTMLAttributes<HTMLElement> & RefAttributes<HTMLElement> }) {
  return (
    <summary {...p.attributs} className="gd-jeu-sommaire">
      <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
      {p.avant}
      <span className="gd-jeu-texte">
        <span className="gd-jeu-titre">{p.icone && <IconeTabler nom={p.icone} />}{p.titre}</span>
        <span className="gd-discret">{p.resume}</span>
      </span>
    </summary>
  );
}

/** En-tête d'une section pliable sans résumé : la flèche de l'application à la place de celle du navigateur. */
export const SommaireSimple = ({ children }: { children: ReactNode }) => <summary className="gd-jeu-sommaire">
  <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span><span className="gd-jeu-texte">{children}</span>
</summary>;
