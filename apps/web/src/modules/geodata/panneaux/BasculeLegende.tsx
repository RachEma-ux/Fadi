/**
 * Légende repliée au téléphone (GWS-472, décision Q17) : une ligne « Légende » qui se déplie. Au bureau, la règle de style
 * masque ce bouton et la légende reste entière.
 */
import { useId, useState, type ReactNode } from "react";
import { IconeTabler } from "./IconeTabler";

export function useBasculeLegende(resume: ReactNode) {
  const corps = useId();
  const [ouverte, setOuverte] = useState(false);
  return {
    corps,
    classe: ouverte ? "" : " gd-legende-pliee",
    bouton: (
      <button type="button" className="gd-legende-bascule" aria-expanded={ouverte} aria-controls={corps} onClick={() => setOuverte(!ouverte)} data-gd-legende-bascule>
        <span className="gd-legende-chevron"><IconeTabler nom="chevron-right" /></span><span className="gd-legende-mot">Légende</span>{resume && <span className="gd-discret">{resume}</span>}
      </button>
    ),
  };
}

/**
 * Hauteur des crédits de la carte, donnée au style : au téléphone, une légende se pose au-dessus d'eux, jamais dessus.
 * Les crédits changent avec les couches : le bloc est suivi tant que la légende est là.
 */
export function suivreCredits(carte: HTMLElement): () => void {
  const credits = carte.querySelector<HTMLElement>(".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib");
  if (!credits) return () => undefined;
  const mesurer = () => carte.style.setProperty("--gd-credits", `${credits.offsetHeight}px`);
  mesurer();
  const taille = new ResizeObserver(mesurer);
  taille.observe(credits);
  return () => { taille.disconnect(); };
}
