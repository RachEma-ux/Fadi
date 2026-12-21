import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { lireModelePlanche } from "@parcours/sandbox-planche-model";
import { PanneauInfoEntite, type ActionsInfoEntite } from "./panneaux-objets";

const vide=()=>({sommets:{},aretes:{},faces:{},courbes:{},occurrences:{}});
function modele(verrouille:boolean){
  const m=lireModelePlanche({racine:{...vide(),occurrences:{o1:{id:"o1",nom:"Témoin",definition:"d2",verrouille,transformation:[1,0,0,2.5,0,2,0,1,0,0,3,0,0,0,0,1]}}},
    definitions:{d2:{id:"d2",nom:"Témoin",genre:"groupe",contenu:vide()}},prochainId:6});
  if(!m)throw Error("fixture");
  return m;
}
it("F05.4 : formulaire natif dans Info entité, trois axes et mesures lues",()=>{
  const actions={poserPositionObjet:()=>true} as unknown as ActionsInfoEntite;
  const s=renderToStaticMarkup(<PanneauInfoEntite modele={modele(false)} selection={["o1"]} dans={undefined} lecture={false} separateur="," actions={actions}/>);
  expect(s).toContain('data-planche-transformation-repere');
  expect(s).toMatch(/data-planche-transformation-axe="x"[^>]*value="2,5"/);
  expect(s).toContain('data-planche-transformation-echelle');
  expect(s).toContain('X 1 / Y 2 / Z 3');
});
it("F05.4 : une occurrence verrouillée reste lisible, mais la saisie XYZ est refusée",()=>{
  const actions={poserPositionObjet:()=>true} as unknown as ActionsInfoEntite;
  const s=renderToStaticMarkup(<PanneauInfoEntite modele={modele(true)} selection={["o1"]} dans={undefined} lecture={false} separateur="," actions={actions}/>);
  expect(s).toMatch(/<input[^>]*disabled[^>]*data-planche-transformation-axe="x"/);
  expect(s).toContain('data-planche-transformation-rotation');
});
