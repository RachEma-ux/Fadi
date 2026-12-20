import { ajouterCourbeControlee } from "./geometrie-libre.js";
import { describe, expect, it } from "vitest";
import { modifierAnnotations, classerSelection, ajouterRectangle, modeleVide, v3, lireDemandeProposition, empreintePlanche, simulerPropositionAgent } from "./index.js";
import { ensemblesIndependantsC5, simulerSelectionC5 } from "./planche-c3-c5-selection.js";

const m = [0, 10, 20].reduce((m, x) => ajouterRectangle(m,v3(x,0,0),v3(2,0,0),v3(0,3,0)).modele, modeleVide());
const ids = Object.keys(m.racine.faces);
const d = lireDemandeProposition({versionBase:1,demande:"Déplacer",portee:{genre:"selection",ids:[...ids,...Object.keys(m.racine.aretes)]},
  proposition:{contrat:"planche-actions/1",nom:"Essai",actions:ids.map(id=>({action:"deplacer",params:{elements:[id],vecteur:[0,0,1]}}))}})!;
const tous=[0,1,2];
describe("Décisions partielles F23",()=>{
  it("rejoue les indices d’origine et laisse le reste indépendant",()=>{
    const r=simulerSelectionC5(m,d,tous,[2,0])!;
    expect(r).toMatchObject({retenus:[0,2],suite:[1]});
    const fin=simulerSelectionC5(r.modele,{...d,versionBase:2},r.suite,[1])!;
    const total=simulerPropositionAgent(m,1,d);
    expect(total.ok && empreintePlanche(total.modele)).toBe(empreintePlanche(fin.modele));
    expect(simulerSelectionC5(r.modele,d,r.suite,[0])).toBeNull();
  });
  it("refuse le vide, les doublons, le lot entier, les indices étrangers et les scripts",()=>{
    for(const indices of [[],[0,0],tous,[3],[-1],[1.5]])expect(simulerSelectionC5(m,d,tous,indices)).toBeNull();
    expect(simulerSelectionC5(m,{...d,script:"indivisible"},tous,[0])).toBeNull();
  });
  it("refuse les effets hors portée et les actions qui se recouvrent",()=>{
    expect(simulerSelectionC5(m,{...d,portee:{genre:"selection",ids}},tous,[0])).toBeNull();
    const a=d.proposition.actions[0]!;
    expect(simulerSelectionC5(m,{...d,proposition:{...d.proposition,actions:[a,a]}},[0,1],[1])).toBeNull();
  });
});

it("refuse avant affichage la destination commune des deux faces balisées, même si seule la troisième est demandée",()=>{
  const balise=modifierAnnotations(m,(a,id)=>{
    const k=id("b");
    a.balises[k]={id:k,nom:"Essai",couleur:"#2f7bd6",visible:true};
    return k;
  });
  const dessin=classerSelection(balise.modele,[...ids,...Object.keys(m.racine.aretes)],balise.extra).modele;
  const vecteurs=[[5,0,0],[-5,0,0],[0,0,1]];
  const lot=lireDemandeProposition({...d,portee:{genre:"balise",id:balise.extra},proposition:{...d.proposition,
    actions:ids.map((id,i)=>({action:"deplacer",params:{elements:[id],vecteur:vecteurs[i]}}))}})!;
  const entier=simulerPropositionAgent(dessin,1,lot);
  expect(entier.ok&&entier.bilan.effaces).toHaveLength(5);
  expect(ensemblesIndependantsC5(dessin,lot,tous)).toBeNull();
  for(const indices of [[0,1],[2],[0],[1]])expect(simulerSelectionC5(dessin,lot,tous,indices)).toBeNull();
});

it("garde indivisibles les deux extrémités qui effacent le même contrôle F03",()=>{
  const dessin=ajouterCourbeControlee(modeleVide(),{type:"points",fermee:false,
    points:[v3(0,0,0),v3(3,2,0),v3(6,0,0)]},12).modele;
  const courbe=Object.values(dessin.racine.courbes)[0]!;
  const actions=[courbe.aretes[0]!,courbe.aretes[11]!].map((id,i)=>({
    action:"deplacer" as const,params:{elements:[id],vecteur:[0,0,i+1]}}));
  const lot=lireDemandeProposition({...d,portee:{genre:"selection",ids:courbe.aretes},proposition:{...d.proposition,actions}})!;
  expect(courbe.controle).toBeDefined();
  expect(simulerPropositionAgent(dessin,1,lot).ok).toBe(true);
  for(const [indice,action] of actions.entries()){
    const seul=simulerPropositionAgent(dessin,1,{...lot,proposition:{...lot.proposition,actions:[action]}});
    expect(seul.ok&&seul.modele.racine.courbes[courbe.id]!.controle).toBeUndefined();
    expect(simulerSelectionC5(dessin,lot,[0,1],[indice])).toBeNull();
  }
  expect(ensemblesIndependantsC5(dessin,lot,[0,1])).toBeNull();
});
