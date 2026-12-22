import { describe, expect, it } from "vitest";
import { segmentsScenario } from "./studio05-scenarios.js";

const s = {racine:{sommets:{a:{id:"a",position:{x:1,y:2,z:3}},b:{id:"b",position:{x:2,y:5,z:8}}},
  aretes:{e:{id:"e",a:"a",b:"b",masquee:true}}}};
const d = {schemaVersion:"studio-document/1",units:"m",frame:"local-2d",objects:[{id:"l",type:"line",
  start:{x:-1,y:0},end:{x:2,y:4},layerId:"masque"}]};
describe("segment de scénario figé",()=>{
  it("conserve les coordonnées et le repère de chaque producteur",()=>{
    expect(segmentsScenario("00",s)).toEqual([{id:"e",repere:"local-3d",unite:"m",debut:{x:1,y:2,z:3},fin:{x:2,y:5,z:8}}]);
    expect(segmentsScenario("01",d)[0]).toEqual({id:"l",repere:"local-2d",unite:"m",debut:{x:-1,y:0},fin:{x:2,y:4}});
  });
  it("conserve la source et ignore le changement de caméra et de visibilité",()=>{
    const origine = structuredClone(s);
    expect(segmentsScenario("00",{...s,camera:{zoom:50},couleur:"red"})).toEqual(segmentsScenario("00",s));
    expect(s).toEqual(origine);
  });
  it("refuse une conversion implicite et les coordonnées non finies",()=>{
    expect(segmentsScenario("01",{...d,units:"ft"})).toEqual([]);
    expect(segmentsScenario("01",{...d,frame:"WGS84"})).toEqual([]);
    expect(segmentsScenario("01",{...d,objects:[{...d.objects[0],end:{x:Infinity,y:0}}]})).toEqual([]);
  });
  it("écarte un segment de longueur nulle",()=>{
    expect(segmentsScenario("01",{...d,objects:[{...d.objects[0],end:d.objects[0]!.start}]})).toEqual([]);
    const b = {id:"b",position:s.racine.sommets.a.position};
    expect(segmentsScenario("00",{racine:{...s.racine,sommets:{...s.racine.sommets,b}}})).toEqual([]);
  });
  it("écarte une arête orpheline et une géométrie non prise en charge",()=>{
    expect(segmentsScenario("00",{racine:{...s.racine,sommets:{}}})).toEqual([]);
    expect(segmentsScenario("01",{...d,objects:[{id:"face",type:"mesh"}]})).toEqual([]);
  });
});
