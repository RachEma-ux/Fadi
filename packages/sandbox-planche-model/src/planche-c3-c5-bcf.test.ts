import {it,expect} from "vitest";
import {grouperVide,modeleVide} from "./geometrie-libre.js";
import {empreintePlanche,lireModelePlanche} from "./delta.js";
import {produitsBcfC5,recevoirBcfC5,revisionBcfC5,type SujetBcfC5} from "./planche-c3-c5-bcf.js";
import {v3} from "./vecteur.js";

const globalId="0abcdefghij12345678901";
function copie(){
  const r=grouperVide(modeleVide());
  const o=r.modele.racine.occurrences[r.occurrence]!;
  const ifc={classe:"IfcWall",globalId};
  return {...r.modele,racine:{...r.modele.racine,occurrences:{[o.id]:{...o,ifc}}}};
}
function sujet():SujetBcfC5{
  return {sujet:"c77a431b-05a5-4bbb-933d-cd54801ccada",titre:"Mur",auteur:"Essai",date:"2026-12-20T10:00:00Z",
    commentaires:[],revision:revisionBcfC5(copie())!,vue:"408cfe80-85ec-44c1-a70a-672f854f133a",
    composants:[globalId],cible:v3(0,0,0),
    camera:{type:"perspective",position:v3(0,1,0),direction:v3(0,-1,0),haut:v3(0,0,1),champ:50}};
}
it("034 relit les identifiants et la révision, sans modifier le modèle lors de l’aperçu",()=>{
  const m=copie(),s=sujet(),avant=empreintePlanche(m);
  expect(produitsBcfC5(m).size).toBe(1);
  expect(recevoirBcfC5(m,{...s,revision:"ancienne"}).etat).toBe("revision");
  for(const composants of [[],["absent"],[globalId,globalId]])
    expect(recevoirBcfC5(m,{...s,composants}).etat).toBe("objets");
  const r=recevoirBcfC5(m,s);
  expect(empreintePlanche(m)).toBe(avant);
  if(r.etat!=="pret")throw Error(r.etat);
  const relu=lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
  expect(relu).toBeTruthy();
  expect(revisionBcfC5(relu)).toBe(s.revision);
  expect(recevoirBcfC5(relu,s).etat).toBe("identique");
  expect(recevoirBcfC5(relu,{...s,titre:"Autre"}).etat).toBe("conflit");
  expect(recevoirBcfC5(grouperVide(relu).modele,s).etat).toBe("revision");
});
it("034 refuse un GlobalId ambigu ou porté par un proxy",()=>{
  const m=copie(),o=Object.values(m.racine.occurrences)[0]!;
  const ambigu={...m,racine:{...m.racine,occurrences:{...m.racine.occurrences,o99:{...o,id:"o99"}}}};
  expect(produitsBcfC5(ambigu).size).toBe(0);
  expect(produitsBcfC5({...m,racine:{...m.racine,occurrences:{[o.id]:{...o,ifc:{classe:"IfcBuildingElementProxy",globalId}}}}}).size).toBe(0);
});

for(const champ of ["reglages","sujet"] as const){
  it("034 relit une copie avec les clés réordonnées du bloc "+champ,()=>{
    const s=sujet();
    s.commentaires=["Premier","Second"].map(texte=>({texte,auteur:s.auteur,date:s.date}));
    const r=recevoirBcfC5(copie(),s);
    if(r.etat!=="pret")throw Error(r.etat);
    const cle=champ==="reglages"?"reglages":"s-"+s.sujet;
    let inverse=false;
    const relu=lireModelePlanche(JSON.parse(JSON.stringify(r.modele),(k,v)=>{
      if(k!==cle)return v;
      inverse=Object.keys(v).length>1;
      return Object.fromEntries(Object.entries(v).reverse());
    }))!;
    expect(inverse).toBe(true);
    expect(empreintePlanche(relu)).toBe(empreintePlanche(r.modele));
    expect(recevoirBcfC5(relu,s).etat).toBe("identique");
    expect(recevoirBcfC5(relu,{...s,commentaires:[...s.commentaires].reverse()}).etat).toBe("conflit");
  });
}
