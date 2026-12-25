import { expect,it } from "vitest";
import { definirPoseDynamique,mesurerEntreFaces,mesurerFaceAjustement } from "./ajuster-dynamique.js";
import { ajouterRectangle,copier,grouper,modeleVide,pousserTirer } from "./geometrie-libre.js";
import { POSITIONS_PLAGE_MAX,boiteDefinition,definirDynamique,definirParametre,estComposantDynamique,estPlageOptionDynamique,estPlageOptionSaisissable,positionOptionDynamique } from "./composants-dynamiques.js";
import { lireModelePlanche } from "./delta.js";
const v=(x:number,y:number,z:number)=>({x,y,z});
const k=Math.SQRT1_2, M=100_000;
const face={contour:[v(M,M,0),v(M+4*k,M,4*k),v(M+4*k,M+2,4*k),v(M,M+2,0)]};
it("mesure une face inclinée et géoréférencée dans son propre repère",()=>{
  const r=mesurerFaceAjustement(face);
  if(!r.ok)throw Error(r.raison);
  expect(r.cadre.largeur).toBeCloseTo(4,9);
  expect(r.cadre.hauteur).toBeCloseTo(2,9);
  expect(r.cadre.origine).toEqual(face.contour[0]);
});
it("mesure l’écart normal entre faces parallèles même si la seconde est décalée dans le plan",()=>{
 const b={contour:face.contour.map(p=>v(p.x-3*k,p.y+8,p.z+3*k)).reverse()};
 const r=mesurerEntreFaces(face,b);
 if(!r.ok)throw Error(r.raison);
 expect(r.distance).toBeCloseTo(3,9);
 expect(mesurerEntreFaces(face,face)).toEqual({ok:false,raison:"faces-confondues"});
 const oblique={contour:[v(0,0,0),v(1,0,0),v(1,1,0),v(0,1,0)]};
 expect(mesurerEntreFaces(face,oblique)).toEqual({ok:false,raison:"faces-non-paralleles"});
 expect(mesurerFaceAjustement({contour:[...oblique.contour,v(0,2,1)]})).toEqual({ok:false,raison:"face-invalide"});
});

function etagere(){
  let m=ajouterRectangle(modeleVide(),v(0,0,0),v(1,0,0),v(0,.3,0)).modele;
  m=pousserTirer(m,Object.keys(m.racine.faces)[0]!,.02).modele;
  const enfant=grouper(m,[...Object.keys(m.racine.aretes),...Object.keys(m.racine.faces)],{genre:"composant",nom:"Tablette"});
  const parent=grouper(enfant.modele,[enfant.occurrence],{genre:"composant",nom:"Étagère témoin"});
  return { ...parent, enfant:enfant.occurrence };
}
it("pose par les axes mesurés et redessine les règles sans toucher une occurrence sœur",()=>{
  const e=etagere();
  const dyn=definirDynamique(e.modele,e.definition,{parametres:[{nom:"LenX",valeur:"1"},{nom:"LenY",valeur:".3"}],
    regles:[{objet:e.enfant,attribut:"LenX",formule:"=LenX"},{objet:e.enfant,attribut:"LenY",formule:"=LenY"}]});
  expect(dyn.erreurs).toEqual([]);
  const copies=copier(dyn.modele,[e.occurrence],v(8,0,0),{copies:1});
  const soeur=Object.values(copies.modele.racine.occurrences).find(o=>o.id!==e.occurrence)!;
  const r=definirPoseDynamique(copies.modele,e.occurrence,{type:"face",face});
  if(!r.ok)throw Error(JSON.stringify(r));
  const origine=copies.modele.definitions[e.definition]!;
  const m=r.modele,d=m.definitions[m.racine.occurrences[e.occurrence]!.definition]!;
  expect(m.racine.occurrences[soeur.id]).toBe(copies.modele.racine.occurrences[soeur.id]);
  expect(m.definitions[e.definition]).toBe(origine);
  expect(d.id).not.toBe(origine.id);
  const b=boiteDefinition(m,d.id)!;
  expect(b.max.x-b.min.x).toBeCloseTo(4,9);
  expect(b.max.y-b.min.y).toBeCloseTo(2,9);
  const o=m.racine.occurrences[e.occurrence]!;
  expect(Math.hypot(o.transformation[0]!,o.transformation[4]!,o.transformation[8]!)).toBeCloseTo(1,9);
  expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))).not.toBeNull();
});
it("entre deux joues conserve la profondeur et refuse une règle de longueur contradictoire",()=>{
  const e=etagere(), gauche={contour:[v(0,0,0),v(0,1,0),v(0,1,1),v(0,0,1)]};
  const droite={contour:gauche.contour.map(p=>v(2,p.y,p.z))};
  const cible={type:"entre",premiere:gauche,seconde:droite} as const;
  const normal=definirDynamique(e.modele,e.definition,{parametres:[],regles:[]});
  const libre=definirPoseDynamique(normal.modele,e.occurrence,cible);
  if(!libre.ok)throw Error(JSON.stringify(libre));
  expect(libre.largeur).toBe(2);
  const o=libre.modele.racine.occurrences[e.occurrence]!;
  expect(o.transformation[0]).toBeCloseTo(2,9);
  expect(o.transformation[5]).toBeCloseTo(1,9);
  const contraint=definirDynamique(e.modele,e.definition,{parametres:[],
    regles:[{objet:e.enfant,attribut:"LenX",formule:"=1"}]});
  const avant=JSON.stringify(contraint.modele);
  expect(definirPoseDynamique(contraint.modele,e.occurrence,cible)).toEqual({ok:false,raison:"dimension"});
  expect(JSON.stringify(contraint.modele)).toBe(avant);
});
it("valide minimum, maximum et pas dans le modèle, y compris après enregistrement",()=>{
  const e=etagere(), p={minimum:.2,maximum:1,pas:.1};
  const initial={parametres:[{nom:"Largeur",valeur:".3",option:{libelle:"Largeur",plage:p}}],regles:[]};
  expect(estComposantDynamique(initial)).toBe(true);
  expect(positionOptionDynamique(.30000000000000004,p)).toBe(1);
  const r=definirDynamique(e.modele,e.definition,initial);
  const valide=lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
  expect(definirParametre(valide,e.definition,"Largeur","0,6").erreurs).toEqual([]);
  const faux=definirParametre(valide,e.definition,"Largeur","0,65");
  expect(faux.modele).toBe(valide);
  expect(faux.erreurs[0]?.cle).toBe("option-hors-plage");
  expect(estComposantDynamique({...initial,parametres:[{...initial.parametres[0],option:{libelle:"Invalide",plage:{...p,pas:-1}}}]})).toBe(false);
});
it("borne à la saisie le nombre de pas d'une plage, sans rendre illisible une plage déjà enregistrée (suivi de #877)",()=>{
  expect(POSITIONS_PLAGE_MAX).toBe(10_000);
  expect(estPlageOptionSaisissable({minimum:0,maximum:10_000,pas:1})).toBe(true);
  expect(estPlageOptionSaisissable({minimum:0,maximum:1,pas:.0001})).toBe(true);
  expect(estPlageOptionSaisissable({minimum:0,maximum:10_001,pas:1})).toBe(false);
  expect(estPlageOptionSaisissable({minimum:0,maximum:1e15,pas:1})).toBe(false);
  expect(estPlageOptionSaisissable({minimum:0,maximum:1,pas:-1})).toBe(false);
  expect(estPlageOptionDynamique({minimum:0,maximum:1e6,pas:1})).toBe(true);
  expect(estComposantDynamique({parametres:[{nom:"L",valeur:"0",option:{libelle:"L",plage:{minimum:0,maximum:1e6,pas:1}}}],regles:[]})).toBe(true);
});
