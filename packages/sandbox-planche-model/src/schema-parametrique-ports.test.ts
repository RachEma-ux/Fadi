import {describe,expect,it} from "vitest";
import {lireNoeudSchemaNatif,refsSchemaNatif,typeSchemaNatif,type TypeSchema} from "./schema-parametrique-ports.js";
describe("ports natifs du graphe",()=>{
  it("sépare l’ordre de construction des ports propres à une signature",()=>{
    const n=lireNoeudSchemaNatif({id:"l",type:"appel",fonction:"longueur",entrees:["a"],apres:"avant"},"l");
    expect(n).not.toBeNull();
    expect(refsSchemaNatif(n!)).toEqual(["a","avant"]);
    expect(typeSchemaNatif(n!,new Map<string,TypeSchema>([["a","entite"],["avant","rien"]]))).toBe("nombre");
    expect(typeSchemaNatif(n!,new Map<string,TypeSchema>([["a","entites"],["avant","rien"]]))).toBeNull();
  });
  it("refuse un appel arbitraire, un champ supplémentaire, le mauvais nombre de ports et les ID ambigus",()=>{
    for(const v of [
      {id:"x",type:"appel",fonction:"fetch",entrees:[]},
      {id:"x",type:"appel",fonction:"faces",entrees:[],code:""},
      {id:"x",type:"appel",fonction:"boite",entrees:["p","l"]},
      {id:"x",type:"appel",fonction:"pousser",entrees:["__proto__","d"]},
      {id:"x",type:"appel",fonction:"faces",entrees:[],apres:undefined},
    ])expect(lireNoeudSchemaNatif(v,"x")).toBeNull();
  });
});
