import { expect, it } from "vitest";
import { controlerPolygoneNuage, dansPolygoneNuage, recadrerNuage } from "./recadrer-nuage.js";
const p=(x:number,y:number)=>({x,y});
const L=[p(0,0),p(4,0),p(4,1),p(1,1),p(1,4),p(0,4)];
it("conserve le bord concave, refuse les contours qui se croisent ou reviennent sur eux-mêmes",()=>{
  expect(controlerPolygoneNuage(L)).toBeNull();
  expect(dansPolygoneNuage(p(1,2),L)).toBe(true);
  expect(dansPolygoneNuage(p(2,2),L)).toBe(false);
  expect(controlerPolygoneNuage([p(0,0),p(2,2),p(0,2),p(2,0)])).toBe("croisement");
  expect(controlerPolygoneNuage([p(0,0),p(2,0),p(1,0),p(1,2)])).toBe("croisement");
  expect(controlerPolygoneNuage([...L,L[0]!])).toBe("doublon");
});
it("garde les couleurs exactes des indices retenus après polygone, boîte et tranche",()=>{
  const points=new Float32Array([1,2,1,2,2,1,0,2,8,0,3,1,3,0,1]);
  const rgb=new Uint16Array([1,2,3,4,5,6,7,8,9,100,200,300,1234,534,588]);
  const r=recadrerNuage(points,{polygone:L,tranche:{altitude:1,epaisseur:.2},boite:{xmin:0,ymin:0,xmax:2,ymax:4}},rgb);
  expect([...r.points]).toEqual([1,2,1,0,3,1]);
  expect([...r.couleurs!]).toEqual([1,2,3,100,200,300]);
  expect(()=>recadrerNuage(points,{},new Uint16Array(1))).toThrow(/désalignés/);
});
