import { expect, it } from "vitest";
import { proposerDispersionFaces } from "./dispersion-faces.js";
import { appliquer, matricePose } from "./geometrie-libre.js";
import { add, dist, v3 } from "./vecteur.js";
const triangles = [{ a:v3(0,0,0), b:v3(2,0,0), c:v3(0,2,2), normale:v3(0,-1,1) }];
const r = { graine: "réglage témoin", quantite: { genre: "nombre", valeur: 7 }, ecart: 0.1, angle: [-25,25], echelle: [1,1], normale:true } as const;
it("place le même nombre avec des bits stables et aligne Z sur le pan sans modifier les coordonnées", () => {
  const a=proposerDispersionFaces(triangles,r);
  expect(a.ok).toBe(true);
  expect(proposerDispersionFaces(triangles,r)).toEqual(a);
  expect(proposerDispersionFaces(triangles,{...r,graine:"autre"})).not.toEqual(a);
  if(!a.ok) return;
  expect(a.poses).toHaveLength(7);
  for(const p of a.poses) {
    expect(p.position.y).toBeCloseTo(p.position.z);
    expect(dist(appliquer(matricePose(v3(0,0,0),p),v3(0,0,1)),add(p.position,v3(0,-Math.SQRT1_2,Math.SQRT1_2)))).toBeLessThan(1e-10);
    for(const autre of a.poses) if(autre!==p) expect(dist(autre.position,p.position)).toBeGreaterThanOrEqual(0.1);
  }
  const p={position:v3(1,2,3),angle:45,echelle:1};
  expect(matricePose(v3(0,0,0),{...p,normale:v3(0,0,1)})).toEqual(matricePose(v3(0,0,0),p));
});
it("refuse un plafond et un espacement impossible, jamais de proposition partielle", () => {
  expect(proposerDispersionFaces(triangles,{...r,quantite:{genre:"nombre",valeur:2001}})).toMatchObject({ok:false,raison:"plafond"});
  expect(proposerDispersionFaces(triangles,{...r,ecart:100})).toMatchObject({ok:false,raison:"ecart",attendu:7,disponible:1});
});
