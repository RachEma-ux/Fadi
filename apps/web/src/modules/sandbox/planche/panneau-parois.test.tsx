import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it,vi } from "vitest";
import { modeleVide, poserMurs, v3 } from "@parcours/sandbox-planche-model";
import { PanneauParois } from "./panneau-parois";

const options={portee:"tout" as const,selection:[],onPortee:vi.fn(),onMontrer:vi.fn(),onExporter:vi.fn()};
it("Le panneau Parois affiche la mesure native sans inventer de couches",()=>{
  const r=poserMurs(modeleVide(),[[v3(0,0,0),v3(4,0,0)]],{hauteur:3,epaisseur:.2,reference:"axe"});
  if(!r.ok)throw new Error(r.erreur);
  const html=renderToStaticMarkup(createElement(PanneauParois,{...options,onglet:"parois",modele:r.modele}));
  expect(html).toContain('data-planche-paroi-net="12"');
  expect(html).toContain("Le mur ne déclare pas de couches.");
  expect(html).toContain("data-planche-parois-csv");
});
it("L’enveloppe sans nord ne montre aucun secteur",()=>{
  const html=renderToStaticMarkup(createElement(PanneauParois,{...options,onglet:"enveloppe",modele:modeleVide()}));
  expect(html).toContain("Orientation non évaluée");
  expect(html).not.toContain("data-planche-paroi-secteur");
});
