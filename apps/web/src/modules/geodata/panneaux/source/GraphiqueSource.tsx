import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { presentationNative as m } from "./messages";
import "./GraphiqueSource.css";

const largeurNative = 560;
const formatExact = {
  fr: new Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 21 }),
  en: new Intl.NumberFormat("en", { maximumSignificantDigits: 21 }),
};

export function formaterValeurSource(valeur: number): string {
  const anglais = typeof document !== "undefined" && document.documentElement.lang.startsWith("en");
  return formatExact[anglais ? "en" : "fr"].format(valeur);
}

interface CadreGraphique {
  largeur: number;
  gauche: number;
  droite: number;
}

/** Ajuste le SVG natif à la largeur disponible et garde ses longues annotations atteignables. */
export function GraphiqueSource({ children }: { children: (largeur: number) => ReactNode }) {
  const conteneur = useRef<HTMLDivElement>(null);
  const [cadre, fixerCadre] = useState<CadreGraphique>({ largeur: largeurNative, gauche: 0, droite: 0 });

  useLayoutEffect(() => {
    const element = conteneur.current;
    if (!element) return;
    const mesurer = () => {
      const largeur = element.clientWidth || largeurNative;
      const svg = element.querySelector<SVGSVGElement>(".gd-graphique svg");
      const limite = svg?.getBoundingClientRect();
      let gauche = 0;
      let droite = 0;
      if (svg && limite) {
        for (const texte of svg.querySelectorAll(".gd-txt")) {
          const boite = texte.getBoundingClientRect();
          gauche = Math.max(gauche, Math.ceil(limite.left - boite.left));
          droite = Math.max(droite, Math.ceil(boite.right - limite.right));
        }
      }
      fixerCadre((ancien) => ancien.largeur === largeur && ancien.gauche === gauche && ancien.droite === droite
        ? ancien : { largeur, gauche, droite });
    };
    mesurer();
    let image = 0;
    const planifier = () => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(mesurer);
    };
    const redimensionnement = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(planifier);
    redimensionnement?.observe(element);
    const contenu = new MutationObserver(planifier);
    contenu.observe(element, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ["viewBox", "x", "y", "transform"] });
    return () => {
      cancelAnimationFrame(image);
      redimensionnement?.disconnect();
      contenu.disconnect();
    };
  }, []);

  const defilement = cadre.gauche > 0 || cadre.droite > 0;
  return <div ref={conteneur} className="gd-source-graphique" data-gd-source-graphique-debordement={defilement ? "" : undefined}
    tabIndex={defilement ? 0 : undefined} role={defilement ? "region" : undefined} aria-label={defilement ? m.graphique : undefined}>
    <div style={defilement ? { width: cadre.largeur + cadre.gauche + cadre.droite,
      paddingLeft: cadre.gauche, paddingRight: cadre.droite } : undefined}>
      {children(Math.min(largeurNative, cadre.largeur))}
    </div>
  </div>;
}
