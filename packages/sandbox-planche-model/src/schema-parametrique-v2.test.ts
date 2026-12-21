import {describe,expect,it} from "vitest";
import {ajouterRectangle,modeleVide,v3} from "./index.js";
import {executerScript} from "./scripts.js";
import {compilerSchema} from "./schema-parametrique.js";
import {poserSchemaParametrique,preparerSchemaParametrique} from "./schema-parametrique-planche.js";
const nombre=(id:string,valeur:number)=>({type:"parametre",id,valeur});
const appel=(id:string,fonction:string,...entrees:string[])=>({type:"appel",id,fonction,entrees});
const graphe={
  id:"lecture-nat",nom:"Carré",version:2,
  controles:{zero:{min:0,max:2,unite:"sans"}},
  noeuds:[
    nombre("zero",0),appel("select","selection"),
    {type:"indice",id:"face",liste:"select",indice:"zero"},appel("aire","aire","face"),
    {type:"point",id:"origine",xyz:["zero","zero","zero"]},
    nombre("un",1),appel("volume","boite","origine","aire","un","un"),
    appel("objet","composant","volume"),
  ],
};
describe("F18.6b · schéma natif v2",()=>{
  const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(3,0,0),v3(0,4,0)).modele;
  const id=Object.keys(m.racine.faces)[0]!;
  it("lit la sélection réelle et produit un groupe imbriqué sur une copie isolée",()=>{
    const p=preparerSchemaParametrique(m,graphe);expect(p.ok).toBe(true);
    if(!p.ok)throw Error("préparation");
    const commande={modele:m,selection:[id],nomGroupe:p.schema.nom};
    const r=executerScript(p.code,p.scratch,{lectureSchema:commande});
    expect(r.erreur).toBeNull();
    const res=poserSchemaParametrique(m,p.schema,r.modele);
    expect(res?.racine.faces[id]).toBe(m.racine.faces[id]);
    expect(Object.keys(res?.definitions??{})).toHaveLength(2);
    expect(Object.keys(res?.racine.occurrences??{})).toHaveLength(1);
    if(!res)throw Error("pose");
    const p2=preparerSchemaParametrique(res,graphe);
    if(!p2.ok)throw Error("préparation 2");
    const r2=executerScript(p2.code,p2.scratch,{lectureSchema:{...commande,modele:res}});
    const res2=poserSchemaParametrique(res,p2.schema,r2.modele);
    expect(Object.keys(res2?.definitions??{})).toHaveLength(2);
    expect(Object.keys(res2?.racine.occurrences??{})).toEqual(Object.keys(res.racine.occurrences));
  });
  it("refuse paramètres hors borne, signature incompatible et mutations visant une face de la Planche",()=>{
    expect(compilerSchema({...graphe,controles:{zero:{min:1,max:2,unite:"sans"}}})).toMatchObject({ok:false,noeud:"zero"});
    const q=compilerSchema({...graphe,noeuds:[...graphe.noeuds,appel("mauvaise","boite","face","un","un","un")]});
    expect(q).toMatchObject({ok:false,raison:"type",noeud:"mauvaise"});
    const p=preparerSchemaParametrique(m,{...graphe,noeuds:[...graphe.noeuds,appel("effacement","effacer","face")]});
    if(!p.ok)throw Error("préparation");
    const r=executerScript(p.code,p.scratch,{lectureSchema:{modele:m,selection:[id],nomGroupe:"Refus"}});
    expect(r.erreur?.cle).toBe("introuvable");
    expect(r.modele).toBe(p.scratch);
    expect(m.racine.faces[id]).toBeDefined();
  });
});
