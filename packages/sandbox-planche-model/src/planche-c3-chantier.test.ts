import { expect,it } from "vitest";
import { ajouterRectangle,grouper,modeleVide,type Id } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
import { creerLocal,locauxTries } from "./locaux.js";
import { guidIfc } from "./echanges-ifc.js";
import { poserProprieteIfc } from "./proprietes-ifc.js";
import { exporterCobie } from "./planche-c3-cobie.js";
import { estRelevePercements } from "./planche-c3-percements.js";
import { champRecadre,estFichePC6,residusPC6,type FichePC6 } from "./planche-c3-pc6.js";

it("COBie conserve le GlobalId F16 et les absences, échappe le texte, ne modifie pas le local",()=>{
  const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
  const r=creerLocal(sol,Object.keys(sol.racine.faces)[0] as Id,{numero:"1",nom:"A&B <C>",hauteur:3});
  if (!r.ok) throw Error();
  const avant=JSON.stringify(r.modele);
  const xml=exporterCobie(r.modele);
  expect(xml).toContain("A&amp;B &lt;C&gt;");
  expect(xml).toContain(guidIfc("local|"+locauxTries(r.modele)[0]!.id));
  expect(xml).toContain("non évalué");
  expect(JSON.stringify(r.modele)).toBe(avant);
});
it("lit une propriété nulle au sens numérique comme zéro et la classe F16",()=>{
  const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
  const g=grouper(sol,[...Object.keys(sol.racine.faces),...Object.keys(sol.racine.aretes)] as Id[],{nom:"Essai",genre:"composant"});
  const p=poserProprieteIfc(g.modele,g.occurrence,{jeu:"Essai",nom:"Mesure",valeur:"0",genre:"nombre"});
  if (!p.ok) throw Error();
  const xml=exporterCobie(p.modele);
  expect(xml).toContain(">Mesure<");
  expect(xml).toContain(">0<");
  expect(xml).toContain("IfcBuildingElementProxy");
});
it("rejette les relevés mal formés",()=>{
  const r={repere:"local",reference:"A",unite:"m",source:"B",lignes:[{ouvrage:"1",cotes:{x:null}}]};
  expect(estRelevePercements(r)).toBe(true);
  expect(estRelevePercements({...r,lignes:[null]})).toBe(false);
  expect(estRelevePercements({...r,lignes:[{ouvrage:"1",cotes:{x:""}}]})).toBe(false);
});
it("PC6 vérifie le fond, le repère, la perspective et recalcule les résidus en pixels de la photo",()=>{
  const image={nom:"fond",sha256:"abc",largeur:400,hauteur:200};
  const f:FichePC6={format:"PC6-1",repere:"local",unite:"m",image,
    camera:{projection:"perspective",champImage:40,position:v3(0,0,0),cible:v3(1,1,1)},
    points:[{local:v3(1,1,1),photo:{x:100,y:100}}]};
  expect(estFichePC6(f,image)).toBe(true);
  expect(estFichePC6(f,{...image,sha256:"def"})).toBe(false);
  expect(estFichePC6({...f,repere:"geographic"},image)).toBe(false);
  expect(estFichePC6({...f,points:[null]},image)).toBe(false);
  expect(estFichePC6({...f,camera:{...f.camera,verticales:true}},image)).toBe(true);
  expect(estFichePC6({...f,camera:{...f.camera,verticales:"oui"}},image)).toBe(false);
  const cadre={x:10,y:20,l:200,h:100};
  expect(residusPC6(f,cadre,()=>({x:61.5,y:72}))).toEqual([{dx:3,dy:4,distance:5}]);
  expect(residusPC6(f,cadre,()=>null)).toEqual([null]);
  expect(champRecadre(champRecadre(40,0.6),1/0.6)).toBeCloseTo(40,10);
});
