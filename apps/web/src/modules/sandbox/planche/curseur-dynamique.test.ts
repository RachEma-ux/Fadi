import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { CurseurDynamique,ReglagePlage } from "./curseur-dynamique";

it("expose le même pas entier dans la vue et le panneau, sans valeur hors plage",()=>{
  const plage={minimum:.2,maximum:1,pas:.1};
  const x=renderToStaticMarkup(createElement(CurseurDynamique,{nom:"Largeur",valeur:.3,plage,lecture:false,valider:()=>{},afficher:String}));
  expect(x).toContain('data-planche-dynamique-curseur="Largeur"');
  expect(x).toMatch(/min="0" max="8" step="1"/);
  expect(x).toContain('value="1"');
  expect(renderToStaticMarkup(createElement(CurseurDynamique,{nom:"Largeur",valeur:.35,plage,lecture:false,valider:()=>{},afficher:String}))).toBe("");
  const ro=renderToStaticMarkup(createElement(ReglagePlage,{plage,lecture:true,valider:()=>{}}));
  expect(ro).toContain('<fieldset data-planche-dynamique-plage="true" disabled=""');
});

it("refuse en l'expliquant une plage de plus de 10 000 pas, et n'affiche rien pour une plage valide (suivi de #877)",()=>{
  const trop=renderToStaticMarkup(createElement(ReglagePlage,{plage:{minimum:0,maximum:1e6,pas:1},lecture:false,valider:()=>{}}));
  expect(trop).toMatch(/data-plage-appliquer="true" disabled=""/);
  expect(trop).toContain("data-plage-invalide");
  expect(trop).toContain("10000");
  const bonne=renderToStaticMarkup(createElement(ReglagePlage,{plage:{minimum:.2,maximum:1,pas:.1},lecture:false,valider:()=>{}}));
  expect(bonne).not.toContain("data-plage-invalide");
  expect(bonne).not.toMatch(/data-plage-appliquer="true" disabled=""/);
});
