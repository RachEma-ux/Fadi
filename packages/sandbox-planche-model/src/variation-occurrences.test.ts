import { expect, it } from "vitest";
import { proposerVariationOccurrences } from "./variation-occurrences.js";

const r={graine:21, translation:[[-1,1],[0,0],[0,0]], rotation:[-15,15], echelle:[0.9,1.1], materiaux:["b","a"], retirerPourcent:25, remplacement:{definition:"d2",pourcent:50}} as const;
it("fige les quotas et sépare retrait et remplacement indépendamment de l'ordre de sélection", () => {
  const x = proposerVariationOccurrences(["o1","o2","o3","o4"],r);
  expect(proposerVariationOccurrences(["o3","o4","o1","o2","o1"],r)).toEqual(x);
  expect(x.ok).toBe(true);
  if(!x.ok)return;
  expect(x.retires).toHaveLength(1);
  expect(x.modifications.filter(m=>m.definition)).toHaveLength(2);
  expect(x.modifications.some(m=>x.retires.includes(m.id))).toBe(false);
  expect(x.modifications.every(m=> m.translation.x>=-1 && m.translation.x<=1 && m.echelle>=0.9 && m.echelle<=1.1)).toBe(true);
  expect(proposerVariationOccurrences(["o1"],{...r,retirerPourcent:60,remplacement:{definition:"d2",pourcent:60}})).toMatchObject({ok:false,raison:"quotas"});
});
