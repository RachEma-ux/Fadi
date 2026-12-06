import { expect,it } from "vitest";
import { completerFormuleDynamique,diagnostiquerFormuleDynamique,grapheFormulesDynamiques,insererPropositionFormule } from "./aide-formules-dynamiques.js";
import { definirDynamique } from "./composants-dynamiques.js";
import { creerGroupeDepuisFaces,modeleVide } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
const ctx={parametres:["Largeur","Hauteur"],projet:["Module"],objets:["Montant"]};
it("remplace au curseur, complète Projet!, attributs et fonctions en laissant la suite intacte",()=>{
  const a=completerFormuleDynamique("=Projet!Mod*2",11,ctx);
  expect(a.propositions).toHaveLength(1);
  expect(insererPropositionFormule("=Projet!Mod*2",a,a.propositions[0]!).texte).toBe("=Projet!Module*2");
  expect(completerFormuleDynamique("=Montant!Len",12,ctx).propositions.map(p=>p.texte)).toEqual(["Montant!LenX","Montant!LenY","Montant!LenZ"]);
  expect(completerFormuleDynamique("=rou(2, 0)",4,ctx).propositions[0]?.texte).toBe("ROUND");
  expect(completerFormuleDynamique("=Largeur",8,ctx).propositions).toEqual([]);
  expect(completerFormuleDynamique('="La"',4,ctx).propositions).toEqual([]);
});
it("ne confond pas une chaîne, un paramètre du projet et un attribut ; trace les boucles seules",()=>{
  const g=grapheFormulesDynamiques({objets:[{id:"o1",nom:"Montant"}],projet:["Module"],parametres:[
    {nom:"A",valeur:"=B+Projet!Module"},{nom:"B",valeur:"=A"},{nom:"Étiquette",valeur:'="A"'},
    {nom:"Inconnue",valeur:"=Absente"},{nom:"Casse",valeur:'="incomplet'},
  ],regles:[{objet:"o1",attribut:"LenX",formule:"=A"},{objet:"o1",attribut:"LenY",formule:"=Montant!LenX"}]});
  const noms=(ids:readonly string[])=>ids.map(id=>g.noeuds.find(n=>n.id===id)?.etiquette);
  expect(g.cycles.map(noms)).toEqual([["A","B"]]);
  expect(g.liens.map(x=>noms([x.depuis,x.vers]))).toContainEqual(["Projet!Module","A"]);
  expect(g.liens.map(x=>noms([x.depuis,x.vers]))).toContainEqual(["Montant!LenX","Montant!LenY"]);
  expect(g.liens.map(x=>noms([x.depuis,x.vers]))).not.toContainEqual(["A","Étiquette"]);
  expect(g.noeuds.find(n=>n.etiquette==="Absente")?.manquant).toBe(true);
  expect(g.diagnostics[0]?.cle).toBe("guillemet");
});

it("dépiste la faute à la frappe avec le solveur natif sans écrire dans le modèle",()=>{
  const d=creerGroupeDepuisFaces(modeleVide(),[[[v3(0,0,0),v3(1,0,0),v3(0,1,0)]]],{genre:"composant"});
  const p=definirDynamique(d.modele,d.definition,{parametres:[{nom:"Largeur",valeur:"1 m"}],regles:[]});
  const snap=JSON.stringify(p.modele);
  const cible={type:"parametre",index:0} as const;
  expect(diagnostiquerFormuleDynamique(p.modele,d.definition,cible,"=1/0")?.cle).toBe("division");
  expect(diagnostiquerFormuleDynamique(p.modele,d.definition,cible,"2 cm")).toBeNull();
  expect(diagnostiquerFormuleDynamique(p.modele,d.definition,cible,"=Largeur")?.cle).toBe("circulaire");
  expect(JSON.stringify(p.modele)).toBe(snap);
});

it("distingue exactement la casse des noms Projet! et propose de la corriger",()=>{
  const a=completerFormuleDynamique("=Projet!module",14,ctx);
  expect(a.propositions.map(p=>p.texte)).toEqual(["Projet!Module"]);
  const g=grapheFormulesDynamiques({objets:[],projet:["Module"],regles:[],
    parametres:[{nom:"A",valeur:"=Projet!Module + Projet!module"}]});
  expect(g.noeuds.filter(n=>n.type==="projet").map(n=>[n.etiquette,n.manquant])).toEqual([["Projet!Module",false],["Projet!module",true]]);
});

it("traite le plafond natif des paramètres et règles sans ajouter de faux cycles",()=>{
  const parametres=Array.from({length:64},(_,i)=>({nom:`P${i}`,valeur:i===0?"=P63":`=P${i-1}`}));
  const objets=Array.from({length:512},(_,i)=>({id:`o${i}`,nom:`Panneau${i}`}));
  const regles=objets.map((o,i)=>({objet:o.id,attribut:"LenX",formule:i===0?"=P63":`=Panneau${i-1}!LenX`}));
  const g=grapheFormulesDynamiques({parametres,objets,regles,projet:[]});
  expect(g.cycles.map(c=>c.length)).toEqual([64]);
  expect(g.noeuds).toHaveLength(576);
  expect(g.liens).toHaveLength(576);
  expect(g.diagnostics).toEqual([]);
});
