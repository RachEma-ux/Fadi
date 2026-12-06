import { expect,it } from "vitest";
import { ajouterRectangle, copier, grouper, grouperVide, matriceChemin, modeleVide, modifierAnnotations, tourner, deplacer, verrouillerOccurrences } from "./geometrie-libre.js";
import { analyserRangement, rangerObjets } from "./rangement-objets.js";
import { v3 } from "./vecteur.js";
import { geometrieVisible } from "./inference.js";
import { poserMurs, mursDuModele } from "./murs.js";
import { poserBaie } from "./baies.js";

const ok=<T extends {ok:boolean}>(a:T):Extract<T,{ok:true}>=>{ if (!a.ok) throw new Error(JSON.stringify(a)); return a as Extract<T,{ok:true}>; };
const points=(m:ReturnType<typeof modeleVide>)=>geometrieVisible(m).faces.flatMap((f)=>f.exterieur.map((p)=>[p.x,p.y,p.z].map((v)=>v.toFixed(7)).join(","))).sort();
const rectangle=(m=modeleVide())=>ajouterRectangle(m,v3(0,0,0),v3(2,0,0),v3(0,1,0)).modele;

it("regroupe des faces libres puis les range sans déplacer leurs sommets monde",()=>{
  const m0=rectangle();
  const t=grouperVide(m0,{nom:"Dossier"});
  const m=deplacer(tourner(t.modele,[t.occurrence],v3(0,0,0),v3(0,0,1),Math.PI/3).modele,[t.occurrence],v3(12,-4,3)).modele;
  const face=Object.keys(m.racine.faces)[0]!;
  const q={ids:[face],source:[],cible:[t.occurrence],nomGroupe:"Sélection rangée"};
  expect(analyserRangement(m,q)).toMatchObject({ok:true,libres:1,effectif:1});
  const r=ok(rangerObjets(m,q));
  expect(Object.keys(r.modele.racine.faces)).toHaveLength(0);
  expect(r.ids).toHaveLength(1);
  expect(points(r.modele)).toEqual(points(m));
  expect(matriceChemin(r.modele,[t.occurrence,r.ids[0]!])).not.toBeNull();
  expect(m.racine.faces[face]).toBeDefined();
});

function partage() {
  const objet=rectangle();
  const g=grouper(objet,Object.keys(objet.racine.faces),{nom:"Objet"});
  const t=grouperVide(g.modele,{genre:"composant",nom:"Porte-groupe"});
  const parent=grouper(t.modele,[t.occurrence],{genre:"composant",nom:"Parent"});
  const m=copier(parent.modele,[parent.occurrence],v3(21,0,0)).modele;
  const copie=Object.keys(m.racine.occurrences).find((id)=>id!==g.occurrence && id!==parent.occurrence)!;
  return {m,cible:t.occurrence,objet:g.occurrence,copie,parent:parent.occurrence};
}
it("exige un choix pour une cible physiquement partagée, puis distingue chemins et poses",()=>{
  const {m,cible,objet,copie,parent}=partage();
  const q={ids:[objet],source:[],cible:[copie,cible]};
  expect(analyserRangement(m,q)).toMatchObject({ok:true,instances:2,peutToutes:true,peutUnique:true});
  expect(rangerObjets(m,q)).toEqual({ok:false,erreur:"choix"});
  const tous=ok(rangerObjets(m,{...q,choix:"toutes"}));
  expect(tous.instances).toBe(2);
  expect(matriceChemin(tous.modele,[copie,cible,objet])?.[3]).toBeCloseTo(0,9);
  expect(matriceChemin(tous.modele,[parent,cible,objet])?.[3]).toBeCloseTo(-21,9);
  const unique=ok(rangerObjets(m,{...q,choix:"unique"}));
  expect(unique.instances).toBe(1);
  expect(unique.cible[0]).toBe(copie);
  expect(unique.cible[1]).not.toBe(cible);
  expect(matriceChemin(unique.modele,[parent,cible,objet])).toBeNull();
  expect(matriceChemin(unique.modele,[...unique.cible,objet])?.[3]).toBeCloseTo(0,9);
  expect(points(unique.modele)).toEqual(points(m));
});
it("protège une identité IFC et laisse les autres instances intactes",()=>{
  const {m:base,cible,objet,copie}=partage();
  const o=base.racine.occurrences[objet]!;
  const m={...base,racine:{...base.racine,occurrences:{...base.racine.occurrences,[objet]:{...o,ifc:{classe:"IfcWall",globalId:"0iZrsSeXz7HfwbT9SyUeLt"}}}}};
  const q={ids:[objet],source:[],cible:[copie,cible]};
  expect(rangerObjets(m,{...q,choix:"toutes"})).toEqual({ok:false,erreur:"bim-partage"});
  const r=ok(rangerObjets(m,{...q,choix:"unique"}));
  const def=Object.values(r.modele.definitions).find((d)=>!!d.contenu.occurrences[objet])!;
  expect(def.contenu.occurrences[objet]!.ifc).toEqual(o.ifc ?? m.racine.occurrences[objet]!.ifc);
});
it("ne déplace pas un mur paramétrique avec ses baies hors de la racine, à défaut de support natif",()=>{
  const m0=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(6,0,0)]],{epaisseur:.3,hauteur:3,reference:"axe"}));
  const baie=ok(poserBaie(m0.modele,m0.ids[0]!,{genre:"porte",distance:1,largeur:1,hauteur:2,allege:0,vantaux:1,main:"gauche",cote:"gauche"}));
  const cible=grouperVide(baie.modele);
  const mur=mursDuModele(cible.modele)[0]!;
  expect(mur.baies).toHaveLength(1);
  expect(rangerObjets(cible.modele,{ids:[mur.occurrence],source:[],cible:[cible.occurrence]})).toEqual({ok:false,erreur:"ancrage"});
  expect(mursDuModele(cible.modele)[0]).toEqual(mur);
});
it("refuse verrous, chemin caduc, cycle et sélection partielle sans changer le modèle",()=>{
  const {m,cible,objet,copie, parent}=partage();
  const q={ids:[objet],source:[],cible:[copie,cible]};
  expect(rangerObjets(verrouillerOccurrences(m,[copie],true).modele,q)).toEqual({ok:false,erreur:"verrou"});
  expect(rangerObjets(m,{...q,cible:[copie,"absent"]})).toEqual({ok:false,erreur:"contexte"});
  expect(rangerObjets(m,{...q,ids:[copie],cible:[parent,cible]})).toEqual({ok:false,erreur:"cycle"});
  expect(rangerObjets(m,{...q,ids:[objet,"absent"]})).toEqual({ok:false,erreur:"selection"});
  expect(rangerObjets(m,{ids:[cible],source:[copie],cible:[]})).toEqual({ok:false,erreur:"source-partagee"});
  expect(Object.keys(m.racine.occurrences)).toHaveLength(3);
});
it("respecte la balise verrouillée des arêtes d'une face qu'un regroupement emporterait",()=>{
  const v=rectangle(), t=grouperVide(v);
  const k=Object.keys(t.modele.racine.aretes)[0]!;
  const m=modifierAnnotations(t.modele,(a)=>{a.balises.b1={id:"b1",nom:"Verrou",couleur:"#333333",visible:true,verrouillee:true};}).modele;
  const p={...m,racine:{...m.racine,aretes:{...m.racine.aretes,[k]:{...m.racine.aretes[k]!,balise:"b1"}}}};
  expect(rangerObjets(p,{ids:Object.keys(p.racine.faces),source:[],cible:[t.occurrence]})).toEqual({ok:false,erreur:"verrou"});
});
