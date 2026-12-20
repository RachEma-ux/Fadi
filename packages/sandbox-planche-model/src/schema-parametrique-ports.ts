import { estFonctionSchema, portSchemaCompatible, SIGNATURES_SCHEMA, type ValeurPortSchema } from "./schema-parametrique-catalogue.js";
import type { FonctionScript } from "./scripts.js";

export type NoeudSchemaNatif = {readonly id:string} & (
  | {readonly type:"texte";readonly valeur:string}
  | {readonly type:"point";readonly xyz:readonly [string,string,string]}
  | {readonly type:"indice";readonly liste:string;readonly indice:string}
  | {readonly type:"appel";readonly fonction:FonctionScript;readonly entrees:readonly string[];readonly apres?:string}
);
export type TypeSchema = ValeurPortSchema|"serie";
const propre=(o:object,k:string)=>Object.hasOwn(o,k);
const exact=(o:Record<string,unknown>,k:readonly string[])=>Object.keys(o).length===k.length&&k.every(p=>propre(o,p));
export const idPortSchema=(v:unknown):v is string=>typeof v==="string"&&/^[a-z][a-z0-9-]{0,39}$/.test(v);
const textePort=(v:unknown):v is string=>typeof v==="string"&&v.length<=80&&!/[\u0000-\u001f\u007f]/u.test(v);

export function lireNoeudSchemaNatif(v:Record<string,unknown>,id:string):NoeudSchemaNatif|null{
  switch(v.type){
    case "texte":
      return exact(v,["id","type","valeur"])&&textePort(v.valeur)?{id,type:v.type,valeur:v.valeur}:null;
    case "point":
      return exact(v,["id","type","xyz"])&&Array.isArray(v.xyz)&&v.xyz.length===3&&v.xyz.every(idPortSchema)?
        {id,type:v.type,xyz:[v.xyz[0]!,v.xyz[1]!,v.xyz[2]!]}:null;
    case "indice":
      return exact(v,["id","type","liste","indice"])&&idPortSchema(v.liste)&&idPortSchema(v.indice)?
        {id,type:v.type,liste:v.liste,indice:v.indice}:null;
    case "appel":{
      const apres=propre(v,"apres");
      if(!exact(v,apres?["id","type","fonction","entrees","apres"]:["id","type","fonction","entrees"])||
        !estFonctionSchema(v.fonction)||!Array.isArray(v.entrees)||!v.entrees.every(idPortSchema)||(apres&&!idPortSchema(v.apres)))return null;
      const s=SIGNATURES_SCHEMA[v.fonction],minimum=s.entrees.filter(x=>!x.facultatif).length;
      if(v.entrees.length<minimum||v.entrees.length>s.entrees.length)return null;
      return {id,type:v.type,fonction:v.fonction,entrees:[...v.entrees],...(idPortSchema(v.apres)?{apres:v.apres}:{})};
    }
    default:return null;
  }
}
export function refsSchemaNatif(n:NoeudSchemaNatif):readonly string[]{
  switch(n.type){
    case "texte":return [];
    case "point":return n.xyz;
    case "indice":return [n.liste,n.indice];
    case "appel":return n.apres?[...n.entrees,n.apres]:n.entrees;
  }
}
/** Les dépendances d'ordre sont distinctes des ports de valeur (déplacer et effacer retournent void). */
export function typeSchemaNatif(n:NoeudSchemaNatif,types:ReadonlyMap<string,TypeSchema>):TypeSchema|null{
  switch(n.type){
    case "texte":return "texte";
    case "point":return n.xyz.every(id=>types.get(id)==="nombre")?"point":null;
    case "indice":{
      const l=types.get(n.liste);
      if(types.get(n.indice)!=="nombre")return null;
      if(l==="points")return "point";
      if(l==="entites")return "entite";
      return l==="serie"?"nombre":null;
    }
    case "appel":{
      const s=SIGNATURES_SCHEMA[n.fonction];
      if(n.apres&&!types.has(n.apres))return null;
      return n.entrees.every((id,i)=>{
        const type=types.get(id),p=s.entrees[i];
        return !!p&&!!type&&type!=="serie"&&portSchemaCompatible(p.type,type);
      })?s.sortie:null;
    }
  }
}
