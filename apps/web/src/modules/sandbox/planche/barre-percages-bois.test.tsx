import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BarrePercagesBois, lirePercagesBois, videPercagesBois } from "./barre-percages-bois";
import type { EntreeCatalogueBois } from "@parcours/sandbox-planche-model";
it("lit la trame et le gabarit explicitement, sans substituer une mauvaise version",()=>{
  const c:EntreeCatalogueBois[]=[{id:"taquet",version:5,nom:"Taquet",source:"Fiche",reference:"t1",genre:"quincaillerie",dimensions:{}}];
  const s={...videPercagesBois(),reference:"taquet@5",pas:"48 mm",origineX:"0,14",origineY:"0.09",trous:"0,14;0,09;4 mm;12 mm"};
  expect(lirePercagesBois(s,c)).toMatchObject({trame:{pas:0.048},gabarit:{ref:{id:"taquet",version:5},percages:[{diametre:0.004,profondeur:0.012}]}});
  expect(lirePercagesBois({...s,reference:"taquet@4"},c)).toBeNull();
  expect(lirePercagesBois({...s,pas:""},c)).toBeNull();
  const html=renderToStaticMarkup(<BarrePercagesBois s={s} onSaisie={()=>{}} catalogue={c} lecture={false} valide onConfirmer={()=>{}} onSvg={()=>{}} svgDisponible={false}/>);
  expect(html).toContain('role="toolbar"');
  expect(html).toMatch(/<button[^>]+disabled[^>]+data-planche-percages-svg/);
});
