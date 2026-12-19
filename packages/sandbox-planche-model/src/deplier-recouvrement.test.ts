import { expect, it } from "vitest";
import { trianglesSeRecouvrent, type TrianglePatron } from "./deplier-recouvrement.js";
const t=(a:number,b:number,c:number,d:number,e:number,f:number):TrianglePatron=>[{x:a,y:b},{x:c,y:d},{x:e,y:f}];
it("distingue intérieur, arête de pli, sommet et séparation",()=>{
  const a=t(0,0,2,0,0,2);
  expect(trianglesSeRecouvrent(a,t(0,0,0,-2,2,0))).toBe(false);
  expect(trianglesSeRecouvrent(a,t(0,2,2,2,0,3))).toBe(false);
  expect(trianglesSeRecouvrent(a,t(0,3,2,3,0,4))).toBe(false);
  expect(trianglesSeRecouvrent(a,t(.1,.1,2,1,1,2))).toBe(true);
  expect(trianglesSeRecouvrent(a,t(.1,.1,.2,.1,.1,.2))).toBe(true);
});
