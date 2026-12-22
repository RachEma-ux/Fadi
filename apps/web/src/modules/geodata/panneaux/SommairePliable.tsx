import type { ReactNode } from "react";
import { IconeTabler } from "./IconeTabler";

/** En-tête commun d'une section pliable (`<details>`) : la flèche de l'application, le titre et un résumé d'une ligne. */
export function SommairePliable(p: { icone?: Parameters<typeof IconeTabler>[0]["nom"]; titre: ReactNode; resume: ReactNode; avant?: ReactNode }) {
  return (
    <summary className="gd-jeu-sommaire">
      <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
      {p.avant}
      <span className="gd-jeu-texte">
        <span className="gd-jeu-titre">{p.icone && <IconeTabler nom={p.icone} />}{p.titre}</span>
        <span className="gd-discret">{p.resume}</span>
      </span>
    </summary>
  );
}
