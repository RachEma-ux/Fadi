import {describe,expect,it} from "vitest";
import { ajouterRectangle,modeleVide,v3 } from "./index.js";
import { lireDemandeProposition,simulerPropositionAgent } from "./agents-propositions.js";
const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(2,0,0),v3(0,3,0)).modele;
const face=Object.keys(m.racine.faces)[0]!,arete=Object.keys(m.racine.aretes)[0]!;
const lot={versionBase:3,portee:{genre:"selection",ids:[face,...Object.keys(m.racine.aretes)]},demande:"Déplacer la face",
  proposition:{contrat:"planche-actions/1",nom:"Déplacement",actions:[{action:"deplacer",params:{vecteur:[0,0,1],elements:[face]}}]}};
describe("proposition confirmée de Planche",()=>{
  it("simule en utilisant la sélection autorisée, et refuse une version différente",()=>{
    const r=simulerPropositionAgent(m,3,lot);
    expect(r).toMatchObject({ok:true,bilan:{modifies:expect.arrayContaining([face])}});
    expect(simulerPropositionAgent(m,4,lot)).toEqual({ok:false,raison:"perimee"});
    expect(Object.values(m.racine.sommets).every(s=>s.position.z===0)).toBe(true);
  });
  it("refuse les effets indirects hors portée et la fausse identité",()=>{
    expect(simulerPropositionAgent(m,3,{...lot,portee:{genre:"selection",ids:[face]}})).toMatchObject({ok:false,raison:"portee",refus:{elements:expect.arrayContaining([arete])}});
    expect(simulerPropositionAgent(m,3,{...lot,portee:{genre:"groupe",id:"constructor"}})).toEqual({ok:false,raison:"portee"});
    expect(lireDemandeProposition({...lot,acteur:"Agent"})).toBeNull();
  });
  it("refuse la première étape hors portée même si une action ultérieure en efface l’effet",()=>{
    const p={...lot,portee:{genre:"selection",ids:[face]},proposition:{...lot.proposition,
      actions:[{action:"deplacer",params:{elements:face,vecteur:[0,0,1]}},{action:"deplacer",params:{elements:face,vecteur:[0,0,-1]}}]}};
    const r=simulerPropositionAgent(m,3,p);
    expect(r).toMatchObject({ok:false,raison:"portee",refus:{elements:expect.arrayContaining([arete])}});
  });
  it("ordonne les clés sans conserver les tableaux reçus ni accepter un lot hors catalogue",()=>{
    const initial=structuredClone(lot),r=lireDemandeProposition(initial);
    expect(Object.keys(r!.proposition.actions[0]!.params)).toEqual(["elements","vecteur"]);
    initial.proposition.actions[0]!.params.vecteur[0]=99;
    expect(r!.proposition.actions[0]!.params.vecteur).toEqual([0,0,1]);
    expect(lireDemandeProposition({...lot,proposition:{...lot.proposition,actions:[{action:"code",params:{}}]}})).toBeNull();
  });
});
