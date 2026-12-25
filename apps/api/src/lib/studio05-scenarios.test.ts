import { describe, expect, it } from "vitest";
import { lireSegmentsScenario, segmentsScenario } from "./studio05-scenarios.js";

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
  it("dit pourquoi le reste n'est pas proposé, compté par motif, sans perdre les segments lisibles",()=>{
    const ligne = d.objects[0]!;
    expect(lireSegmentsScenario("01",{...d,objects:[ligne,{id:"mur",type:"wall"},{id:"arc",type:"arc"},{...ligne,id:"nul",end:ligne.start},{...ligne,id:"inf",end:{x:Infinity,y:0}},null]})).toEqual({
      segments:segmentsScenario("01",d),
      ecartes:[{motif:"autre-geometrie",nombre:3,exemples:["mur","arc"]},{motif:"longueur-nulle",nombre:1,exemples:["nul"]},{motif:"coordonnees-illisibles",nombre:1,exemples:["inf"]}],
    });
    expect(lireSegmentsScenario("01",{...d,units:"ft"})).toEqual({segments:[],ecartes:[{motif:"source-non-lisible",nombre:1,exemples:[]}]});
    const groupe = {contenu:{aretes:{x:{},y:{}},sommets:{}}};
    expect(lireSegmentsScenario("00",{racine:{...s.racine,aretes:{...s.racine.aretes,o:{id:"o",a:"a",b:"absent"},k:{id:"autre",a:"a",b:"b"}}},definitions:{g:groupe}})).toEqual({
      segments:segmentsScenario("00",s),
      ecartes:[{motif:"extremite-absente",nombre:1,exemples:["o"]},{motif:"coordonnees-illisibles",nombre:1,exemples:["k"]},{motif:"dans-un-groupe",nombre:2,exemples:[]}],
    });
    expect(lireSegmentsScenario("00",s).ecartes).toEqual([]);
  });
});
