import { ajouterCourbeControlee } from "./geometrie-libre.js";
import { describe, expect, it } from "vitest";
import { modifierAnnotations, classerSelection, ajouterRectangle, modeleVide, v3, lireDemandeProposition, empreintePlanche, simulerPropositionAgent } from "./index.js";
import { appliquerSelectionC5, bilanEnsemblesC5, preuveImmediateC5, prouverC5 } from "./planche-c3-c5-selection.js";

const m = [0, 10, 20].reduce((m, x) => ajouterRectangle(m,v3(x,0,0),v3(2,0,0),v3(0,3,0)).modele, modeleVide());
const ids = Object.keys(m.racine.faces);
const d = lireDemandeProposition({versionBase:1,demande:"Déplacer",portee:{genre:"selection",ids:[...ids,...Object.keys(m.racine.aretes)]},
  proposition:{contrat:"planche-actions/1",nom:"Essai",actions:ids.map(id=>({action:"deplacer",params:{elements:[id],vecteur:[0,0,1]}}))}})!;
const tous=[0,1,2], DELAI=60_000;
describe("Décisions partielles F23",()=>{
  it("rejoue les indices d’origine et laisse le reste indépendant",()=>{
    const r=appliquerSelectionC5(m,d,tous,[2,0])!;
    expect(r).toMatchObject({retenus:[0,2],suite:[1]});
    const fin=appliquerSelectionC5(r.modele,{...d,versionBase:2},r.suite,[1])!;
    const total=simulerPropositionAgent(m,1,d);
    expect(total.ok && empreintePlanche(total.modele)).toBe(empreintePlanche(fin.modele));
    expect(appliquerSelectionC5(r.modele,d,r.suite,[0])).toBeNull();
  });
  it("refuse le vide, les doublons, le lot entier, les indices étrangers et les scripts",()=>{
    for(const indices of [[],[0,0],tous,[3],[-1],[1.5]])expect(appliquerSelectionC5(m,d,tous,indices)).toBeNull();
    expect(appliquerSelectionC5(m,{...d,script:"indivisible"},tous,[0])).toBeNull();
  });
  it("prouve une fois, puis décrit le reste sans simuler",()=>{
    const p=prouverC5(m,d,DELAI);
    if(p.etat!=="separable")throw Error(p.etat);
    expect(p.ensembles.map(e=>e.indice)).toEqual(tous);
    // La preuve couvre les décisions successives : le bilan lu dans elle est celui que donnerait le dessin.
    const r=appliquerSelectionC5(m,d,tous,[1])!;
    const reste=simulerPropositionAgent(r.modele,1,{...d,proposition:{...d.proposition,actions:[d.proposition.actions[0],d.proposition.actions[2]]}});
    expect(reste.ok&&[...reste.bilan.modifies].sort()).toEqual(bilanEnsemblesC5(p.ensembles,[0,2]).modifies.sort());
  });
  it("dit qu'elle n'a pas abouti, sans conclure à une dépendance",()=>{
    expect(prouverC5(m,d,0)).toEqual({etat:"trop-longue"});
    const huit=Array.from({length:8},()=>d.proposition.actions[0]!);
    expect(preuveImmediateC5({...d,proposition:{...d.proposition,actions:huit}})).toEqual({etat:"trop-longue"});
    expect(preuveImmediateC5({...d,script:"indivisible"})).toEqual({etat:"indivisible"});
    expect(preuveImmediateC5(d)).toBeNull();
  });
  it("refuse les effets hors portée et les actions qui se recouvrent",()=>{
    expect(prouverC5(m,{...d,portee:{genre:"selection",ids}},DELAI)).toEqual({etat:"indivisible"});
    const a=d.proposition.actions[0]!;
    expect(prouverC5(m,{...d,proposition:{...d.proposition,actions:[a,a]}},DELAI)).toEqual({etat:"indivisible"});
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
  expect(prouverC5(dessin,lot,DELAI)).toEqual({etat:"indivisible"});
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
  for(const action of actions){
    const seul=simulerPropositionAgent(dessin,1,{...lot,proposition:{...lot.proposition,actions:[action]}});
    expect(seul.ok&&seul.modele.racine.courbes[courbe.id]!.controle).toBeUndefined();
  }
  expect(prouverC5(dessin,lot,DELAI)).toEqual({etat:"indivisible"});
});
