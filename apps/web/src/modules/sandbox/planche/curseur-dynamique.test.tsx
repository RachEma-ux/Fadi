import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { CurseurDynamique,ReglagePlage } from "./curseur-dynamique";

it("expose le même pas entier dans la vue et le panneau, sans valeur hors plage",()=>{
  const plage={minimum:.2,maximum:1,pas:.1};
  const x=renderToStaticMarkup(<CurseurDynamique nom="Largeur" valeur={.3} plage={plage} lecture={false} valider={()=>{}} afficher={String}/>);
  expect(x).toContain('data-planche-dynamique-curseur="Largeur"');
  expect(x).toMatch(/min="0" max="8" step="1"/);
  expect(x).toContain('value="1"');
  expect(renderToStaticMarkup(<CurseurDynamique nom="Largeur" valeur={.35} plage={plage} lecture={false} valider={()=>{}} afficher={String}/>)).toBe("");
  const ro=renderToStaticMarkup(<ReglagePlage plage={plage} lecture valider={()=>{}}/>);
  expect(ro).toContain('<fieldset data-planche-dynamique-plage="true" disabled=""');
});
