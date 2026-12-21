import { expect,it } from "vitest";
import { cleCibleRangement, DELAI_RANGEMENT_TACTILE_MS, depotRangementValide, mouvementPremature } from "./glisser-rangement";

it("l'appui tactile distingue l'attente et le mouvement prématuré",()=>{
  expect(DELAI_RANGEMENT_TACTILE_MS).toBe(500);
  expect(mouvementPremature({x:0,y:0},{x:6,y:8})).toBe(false);
  expect(mouvementPremature({x:0,y:0},{x:7,y:8})).toBe(true);
});
it("la cible est un chemin physique et non un id local partagé",()=>{
  expect(cleCibleRangement(["o1","o8"])).not.toBe(cleCibleRangement(["o2","o8"]));
  expect(depotRangementValide(["o1","o8"],["o1"])).toBe(false);
  expect(depotRangementValide(["o1","o8"],["o1","o8","o9"])).toBe(false);
  expect(depotRangementValide(["o1","o8"],["o2","o8"])).toBe(true);
  expect(depotRangementValide(["o1","o8"],[])).toBe(true);
});
