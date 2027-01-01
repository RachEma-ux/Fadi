/**
 * Bouton « Diagramme multicouche » : l'éditeur et son dessin ne sont chargés qu'à l'ouverture, par le bouton ou par une
 * adresse (PRJ-286). Une fois chargé, c'est `DiagrammeEtude` lui-même, avec son propre bouton.
 */
import { useState, type ComponentProps } from "react";
import { AttentePartie, pieceAuBesoin, useAuBesoin } from "../../../lib/au-besoin";
import type { DiagrammeEtude } from "./DiagrammeEtude";
import { IconeTabler } from "./IconeTabler";

const piece = pieceAuBesoin(() => import("./DiagrammeEtude"));

export function DiagrammeAuBesoin(p: Omit<ComponentProps<typeof DiagrammeEtude>, "ouvrirAuMontage">) {
  const [demande, demander] = useState(false);
  const { module, ...attente } = useAuBesoin(piece, demande || !!p.revisionInitiale || !!p.epoqueInitiale);
  if (module) return <module.DiagrammeEtude {...p} ouvrirAuMontage={demande} />;
  const enCours = demande || !!p.revisionInitiale || !!p.epoqueInitiale;
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => demander(true)} data-gd-diagramme>
      <IconeTabler nom="stack-2" /> Diagramme multicouche
    </button>
    {enCours && <AttentePartie {...attente} />}
  </>;
}
