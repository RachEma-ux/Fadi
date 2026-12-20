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
  const commandes = { paire: null, choisirPaire: () => undefined, executer: () => null, focusLanguette: null, visible: () => true };
  const rw = renderToStaticMarkup(createElement(PanneauPatronComplet, { patron: apercu.apercu, separateur: ",", commandes }));
  expect(rw).toContain("data-patron-liaison");
  expect(rw).toContain("data-patron-forme");
  expect(rw).toContain("stroke-dasharray");
  expect(rw).toMatch(/data-patron-commande="reunir-patron"[^>]*>[\s\S]*?data-picto="tabler:arrows-join-2"/);
  expect(rw).toMatch(/data-patron-commande="editer-languette"[^>]*>[\s\S]*?data-picto="tabler:sticker-2"/);
  expect(rw).not.toContain('data-patron-commande="separer-patron"');

  const reuni = apercuDepliage(cible, "sol");
  if (!reuni.ok) throw Error(reuni.raison);
  const rl = renderToStaticMarkup(createElement(PanneauPatronComplet, { patron: reuni.apercu, separateur: ",", commandes }));
  expect(rl).toMatch(/data-patron-commande="separer-patron"[^>]*>[\s\S]*?data-picto="tabler:page-break"/);
  expect(rl).not.toContain('data-patron-commande="editer-languette"');
  const masque = renderToStaticMarkup(createElement(PanneauPatronComplet, {
    patron: apercu.apercu, separateur: ",", commandes: { ...commandes, visible: () => false },
  }));
  expect(masque).not.toContain("data-patron-commande");
  expect(masque).not.toContain("data-patron-appliquer");
});
