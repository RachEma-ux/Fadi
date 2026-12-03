/**
 * Impression à l'échelle (C2, volet D, étape D1b : D7-F11-102). Pur : ni React, ni DOM.
 *
 * - Page d'impression : un `.html` dont chaque feuille porte sa propre page nommée (`@page` à la taille exacte de la
 *   feuille, marges nulles), SVG en millimètres, sans ajustement. Le dialogue d'impression du navigateur garde la main
 *   sur l'échelle : la mire de 100 mm sert à le vérifier au réglet.
 * - Contrôles avant l'envoi : échelles déclarées (une par fenêtre non vide), mire présente, aucune fenêtre hors du cadre.
 *   Ils renseignent, ils ne bloquent pas : rien n'est corrigé.
 */
import { type CompositionFeuille, svgFeuille } from "./feuilles.js";
import { libelleEchelle } from "./echelles.js";

export interface ControlesImpression {
  /** Échelles des fenêtres non vides, triées, sans doublon (libellés « 1:100 ») ; vide = aucune fenêtre à mesurer. */
  readonly echelles: readonly string[];
  /** Toutes les pages portent la mire de 100 mm. */
  readonly mire: boolean;
  /** Titres des fenêtres hors du cadre ; vide = cadre respecté. */
  readonly horsCadre: readonly string[];
}

/** Contrôles avant l'envoi d'un jeu de feuilles à l'impression. */
export function controlesImpression(pages: readonly CompositionFeuille[]): ControlesImpression {
  const echelles = [...new Set(pages.flatMap((p) => p.fenetres.filter((w) => !w.vide).map((w) => w.echelle)))].sort((a, b) => a - b);
  return {
    echelles: echelles.map(libelleEchelle),
    mire: pages.length > 0 && pages.every((p) => !!p.mire),
    horsCadre: pages.flatMap((p) => p.fenetres.filter((w) => w.depasse).map((w) => w.titre)),
  };
}

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const mm = (v: number) => String(Math.round(v * 1000) / 1000);

/**
 * Page d'impression d'un jeu de feuilles : une page nommée par feuille (`size` = largeur × hauteur de la feuille, marges
 * nulles), SVG en millimètres à 100 %. Aucune ressource externe.
 */
export function htmlImpression(pages: readonly CompositionFeuille[], titre: string, langue: "fr" | "en"): string {
  const regles = pages.map((c, i) => `@page p${i}{size:${mm(c.largeur)}mm ${mm(c.hauteur)}mm;margin:0}\n.p${i}{page:p${i};width:${mm(c.largeur)}mm;height:${mm(c.hauteur)}mm}`).join("\n");
  const corps = pages.map((c, i) => `<section class="feuille p${i}" data-page="${i}">${svgFeuille(c)}</section>`).join("\n");
  return `<!doctype html>
<html lang="${langue}">
<head>
<meta charset="utf-8">
<title>${echapper(titre)}</title>
<style>
html,body{margin:0;padding:0;background:rgb(255,255,255)}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.feuille{display:block;overflow:hidden;break-after:page;page-break-after:always}
.feuille:last-child{break-after:auto;page-break-after:auto}
.feuille svg{display:block}
${regles}
</style>
</head>
<body>
${corps}
</body>
</html>
`;
}
