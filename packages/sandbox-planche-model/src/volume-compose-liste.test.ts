import {describe,expect,it} from "vitest";
import {IDENTITE} from "./geometrie-libre.js";
import {ErreurVolume,lireMotifVolume,preparerEditionSourceVolume,type SourceVolume} from "./volume-compose.js";
const s=(id:string,operation:SourceVolume["operation"]="union",active=true):SourceVolume=>
  ({id,operation,active,definition:`d-${id}`,transformation:IDENTITE});
describe("F04.2 — édition bornée de la liste des sources",()=>{
  it("ordonne les opérations sans bouger la base ni réécrire les sources",()=>{
    const base=s("base"),a=s("A","soustraction"),b=s("B","intersection");
    const texte=preparerEditionSourceVolume([base,a,b],{type:"deplacer",id:"B",sens:-1});
    expect(texte).toEqual({ok:true,sources:[base,b,a]});
    expect(preparerEditionSourceVolume([base,a,b],{type:"deplacer",id:"A",sens:-1})).toEqual({ok:false,motif:"bord"});
    expect(preparerEditionSourceVolume([base,a,b],{type:"activer",id:"base",actif:false})).toEqual({ok:false,motif:"base"});
  });
  it("conserve une source désactivée et sa pose, permet de la réactiver",()=>{
    const base=s("base"),a=s("A","soustraction"),b=s("B","intersection");
    const off=preparerEditionSourceVolume([base,a,b],{type:"activer",id:"A",actif:false});
    if(!off.ok)throw Error(off.motif);
    expect(off.sources[1]).toEqual({...a,active:false});
    expect(off.sources[1]!.transformation).toBe(a.transformation);
    const converti=preparerEditionSourceVolume(off.sources,{type:"operation",id:"A",operation:"union"});
    if(!converti.ok)throw Error(converti.motif);
    const on=preparerEditionSourceVolume(converti.sources,{type:"activer",id:"A",actif:true});
    expect(on).toEqual({ok:true,sources:[base,{...a,operation:"union"},b]});
    expect(preparerEditionSourceVolume([base,b],{type:"activer",id:"inconnue",actif:true})).toEqual({ok:false,motif:"source"});
  });
});
describe("F04.2 (revue #761) — motif noté relu en clé pour la vue anglaise",()=>{
  it("retrouve la clé et les paramètres d'un motif du modèle, null pour un motif étranger",()=>{
    expect(lireMotifVolume(new ErreurVolume("sans-base").message)).toEqual({cle:"sans-base",args:{}});
    expect(lireMotifVolume(new ErreurVolume("source-inconnue",{source:"s-12"}).message)).toEqual({cle:"source-inconnue",args:{source:"s-12"}});
    expect(lireMotifVolume(new ErreurVolume("non-solide",{motif:"maillage ouvert (3 arêtes)"}).message)).toEqual({cle:"non-solide",args:{motif:"maillage ouvert (3 arêtes)"}});
    expect(lireMotifVolume("Manifold: not a manifold")).toBeNull();
  });
});
