import {describe,expect,it} from "vitest";
import {lireScriptProposeAgent} from "./agents-script-propose.js";
describe("scripts proposés de Planche",()=>{
  it("relit une source exacte vers le catalogue et conserve les références de lot",()=>{
    const r=lireScriptProposeAgent('// Témoin\r\nplanche.boite([0,0,0], 1, 2, 3);\r\nplanche.grouper("$0", "Bloc");',"Proposition");
    expect(r).toMatchObject({ok:true,source:'// Témoin\nplanche.boite([0,0,0], 1, 2, 3);\nplanche.grouper("$0", "Bloc");',
      proposition:{actions:[{action:"boite",params:{coin:[0,0,0],largeur:1,profondeur:2,hauteur:3}},{action:"grouper",params:{elements:"$0",nom:"Bloc"}}]}});
  });
  it("refuse du code libre, une commande hors catalogue et une référence non produite",()=>{
    expect(lireScriptProposeAgent("const point = [0,0,0]","Plan")).toMatchObject({ok:false,motif:"syntaxe",ligne:1});
    expect(lireScriptProposeAgent("planche.faces()","Plan")).toMatchObject({ok:false,motif:"catalogue",ligne:1});
    expect(lireScriptProposeAgent('planche.effacer("$9")',"Plan")).toMatchObject({ok:false,motif:"parametres",ligne:1});
  });
});
