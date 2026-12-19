import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { apercuDepliage, type CibleDepliage } from "@parcours/sandbox-planche-model";
import { PanneauPatronComplet } from "./panneau-patron-complet";
const a={id:"a",point:{x:0,y:0,z:0}}, b={id:"b",point:{x:1,y:0,z:0}};
const cible:CibleDepliage={nom:"Témoin",originePatron:{x:0,y:0,z:0},faces:[
  {id:"sol",boucles:[[a,b,{id:"s",point:{x:1,y:1,z:0}}]]},
  {id:"mur",boucles:[[b,a,{id:"m",point:{x:0,y:0,z:1}}]]},
]};
it("rend les deux bords numérotés et les contrôles uniquement pour un patron modifiable",()=>{
  const apercu=apercuDepliage(cible,"sol",.02,{liaisons:[],languettes:[]});
  if(!apercu.ok)throw Error(apercu.raison);
  const ro = renderToStaticMarkup(createElement(PanneauPatronComplet, { patron: apercu.apercu, separateur: "," }));
  expect(ro.match(/data-patron-repere="1"/g)).toHaveLength(2);
  expect(ro).toContain("data-patron-coupe");
  expect(ro).toContain("data-patron-pli");
  expect(ro).not.toContain("data-patron-liaison");
  const rw = renderToStaticMarkup(createElement(PanneauPatronComplet, { patron: apercu.apercu, separateur: ",", modifier: () => null }));
  expect(rw).toContain("data-patron-liaison");
  expect(rw).toContain("data-patron-forme");
  expect(rw).toContain("stroke-dasharray");
});
