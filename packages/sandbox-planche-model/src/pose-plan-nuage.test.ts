import { expect,it } from "vitest";
import { proposerPosePlanNuage } from "./pose-plan-nuage.js";
it("pose un repère et une face bornés par les mesures, sans garder les points intérieurs",()=>{
  const p=(x:number,y:number,z:number)=>({x,y,z});
  const r=proposerPosePlanNuage([p(2,0,0),p(2,4,0),p(2,4,1),p(2,0,1),p(2,2,.5)]);
  if(!r.ok)throw Error(r.erreur);
  expect(r.contour).toHaveLength(4);
  expect(r.contour.every(a=>Math.abs(a.x-2)<1e-9)).toBe(true);
  expect([Math.min(...r.contour.map(a=>a.y)),Math.max(...r.contour.map(a=>a.y))]).toEqual([0,4]);
  expect(Math.abs(r.repere.z.x)).toBeCloseTo(1);
  expect(proposerPosePlanNuage([p(0,0,0),p(1,1,1),p(2,2,2)])).toEqual({ok:false,erreur:"alignes"});
});
