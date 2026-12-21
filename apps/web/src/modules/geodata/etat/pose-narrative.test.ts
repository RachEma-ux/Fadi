import { expect, it } from "vitest";
import { etatTimeline } from "@parcours/geodata-model";
import { poseNarrative, type Narration } from "./pose-narrative";

const initiale = {camera:{azimutDeg:-45,elevationDeg:31,zoom:1},espacementM:2.5};
const poses: Narration["poses"] = [
  {id:"a",instantMs:0,couches:["sol"],camera:{azimutDeg:350,elevationDeg:10,zoom:1},espacementM:0},
  {id:"b",instantMs:1000,couches:[],camera:{azimutDeg:10,elevationDeg:30,zoom:2},espacementM:5},
  {id:"c",instantMs:61000,couches:["sol"]},
];
function lire(p: number) {
  const e = etatTimeline({etat:"presente", etapes:poses},p);
  if(e.etat!=="presente") throw new Error();
  return poseNarrative(poses,e,initiale);
}
it("suit le chemin angulaire court et conserve un espacement nul explicite",()=>{
  expect(lire(0).espacementM).toBe(0);
  expect(lire(1/6)).toEqual({camera:{azimutDeg:360,elevationDeg:20,zoom:1.5},espacementM:2.5});
});
it("retrouve le cadrage initial sans pose et rejoue le même instant en arrière",()=>{
  const avant=lire(0.5);
  expect(lire(1)).toEqual(initiale);
  expect(lire(0.5)).toEqual(avant);
  expect(poses[2]).not.toHaveProperty("camera");
});
