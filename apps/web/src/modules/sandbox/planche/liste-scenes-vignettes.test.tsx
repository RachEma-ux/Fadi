import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import { modeleVide,modifierAnnotations,v3 } from "@parcours/sandbox-planche-model";
import { ListeMesScenes } from "./liste-scenes";
import { disponibiliteScene } from "./commandes-objets";

const m=modifierAnnotations(modeleVide(),a=>{
  a.scenes.v1={id:"v1",nom:"Vue témoin",position:v3(2,3,4),cible:v3(0,0,0),champDeVision:45,projection:"perspective"};
}).modele;
const noop=()=>{};
const actions={appliquer:noop,renommer:noop,dupliquer:noop,supprimer:noop,creerDossier:noop,supprimerDossier:noop,deplacer:noop,decaler:noop};
describe("F14.4 · Scènes",()=>{
  const html=(urls:ReadonlyMap<string,string>)=>renderToStaticMarkup(<ListeMesScenes modele={m} lecture={false} active={null}
    edition={null} onEdition={noop} actions={{...actions,vignettes:{urls,recalculer:noop}}} />);
  it("nom seul tant que la capture est indisponible ; commandes natives de recalcul et de grille",()=>{
    const r=html(new Map());
    expect(r).toContain("Vue témoin");
    expect(r).not.toContain("data-planche-scene-vignette=");
    expect(r).toContain("Recalculer les vignettes");
    expect(r).toContain("Grille des scènes");
    expect(disponibiliteScene("recalculer-vignettes-scenes",{lecture:true,typesGabarit:0,plan:false,nombreScenes:0}).disponible).toBe(false);
    expect(disponibiliteScene("recalculer-vignettes-scenes",{lecture:true,typesGabarit:0,plan:false,nombreScenes:1}).disponible).toBe(true);
  });
  it("cadre vide tant que la vignette se calcule, jamais une autre image",()=>{
    const r=renderToStaticMarkup(<ListeMesScenes modele={m} lecture={false} active={null} edition={null} onEdition={noop}
      actions={{...actions,vignettes:{urls:new Map(),attente:new Set(["v1"]),recalculer:noop}}} />);
    expect(r).toContain('data-planche-scene-vignette-attente="v1"');
    expect(r).not.toContain("<img");
  });
  it("insère une vignette décorative sans masquer le nom ni changer l'identité de la scène",()=>{
    const r=html(new Map([["v1","blob:fadi-v1"]]));
    expect(r).toContain('src="blob:fadi-v1"');
    expect(r).toContain('alt=""');
    expect(r).toContain('data-planche-scene-vignette="v1"');
    expect(r).toContain('data-planche-scene-choisir="v1"');
    expect(r).toContain("Vue témoin");
    expect(r).not.toContain("data:image");
  });
});
