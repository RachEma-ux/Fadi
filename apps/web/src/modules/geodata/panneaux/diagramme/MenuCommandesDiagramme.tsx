import { useId, useLayoutEffect, useRef } from "react";
import { MENU_DIAGRAMME, type EtapeMenuDiagramme } from "../../raccourcis";

export function MenuCommandesDiagramme({ etape, modifier, exporterGlb, motifGlb }: {
  etape: EtapeMenuDiagramme;
  modifier(etape: EtapeMenuDiagramme): void;
  exporterGlb(): void;
  motifGlb?: string | undefined;
}) {
  const liste = useId();
  const aide = useId();
  const entree = useRef<HTMLButtonElement>(null);
  const famille = useRef<HTMLButtonElement>(null);
  const commande = useRef<HTMLButtonElement>(null);
  const groupe = useRef<HTMLDivElement>(null);
  const precedente = useRef<EtapeMenuDiagramme>("ferme");
  useLayoutEffect(() => {
    if (etape === precedente.current) return;
    precedente.current = etape;
    if (etape === "ferme") entree.current?.focus();
    else if (etape === "familles") famille.current?.focus();
    else if (motifGlb) groupe.current?.focus();
    else commande.current?.focus();
  }, [etape, motifGlb]);
  const { ouverture, echanges, glb } = MENU_DIAGRAMME;
  const ouvert = etape !== "ferme";
  return <div data-gd-commandes-diagramme>
    <button ref={entree} type="button" aria-expanded={ouvert} aria-controls={liste}
      aria-keyshortcuts={ouverture.raccourci} onClick={() => modifier(ouvert ? "ferme" : "familles")}>
      {ouverture.libelle}
    </button>
    <div id={liste} hidden={!ouvert} role="group" aria-label={ouverture.libelle}>
      <button ref={famille} type="button" aria-expanded={etape === "echanges"}
        aria-keyshortcuts={echanges.raccourci} onClick={() => modifier(etape === "echanges" ? "familles" : "echanges")}>
        {echanges.libelle}
      </button>
      {etape === "echanges" && <div ref={groupe} role="group" aria-label={echanges.libelle} aria-describedby={motifGlb ? aide : undefined} tabIndex={-1}>
        <button ref={commande} type="button" disabled={!!motifGlb} aria-keyshortcuts={glb.touche} onClick={exporterGlb}>
          <img src={glb.pictogramme} alt="" width="18" height="18" /> {glb.libelle}
        </button>
        {motifGlb && <small id={aide}>{motifGlb}</small>}
      </div>}
    </div>
  </div>;
}
