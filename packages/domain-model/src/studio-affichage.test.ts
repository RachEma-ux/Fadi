import { expect, it } from "vitest";
import { reviserAffichageEtude } from "./studio-affichage";
import type { RepresentationEtude } from "./studio-etude";

it("préserve toutes les références de résultat et isole les révisions de présentation", () => {
  const initial: RepresentationEtude = {format:"studio.representation/1",representation:{id:"vue1",revision:"1"},
    resultats:[{id:"terrain",revision:"7"},{id:"pente",revision:"3"}],vue:"Perspective",camera:{z:1},
    style:null,legendes:[],annotations:["note"],narration:null};
  const affichage = {vue:"Rayons X",mode:"Topographique",camera:{z:2},style:{id:"palette",revision:"2"},legendes:["Terrain"]};
  const suivante = reviserAffichageEtude(initial,"2",affichage);
  expect(suivante.resultats).toEqual(initial.resultats);
  expect(suivante.mode).toBe("Topographique");
  expect(suivante.representation).toEqual({id:"vue1",revision:"2"});
  suivante.resultats[0]!.revision="8";
  suivante.camera.z=3;
  expect(initial.resultats[0]!.revision).toBe("7");
  expect(initial.camera).toEqual({z:1});
  expect(affichage.camera.z).toBe(2);
  expect(() => reviserAffichageEtude(initial,"1",affichage)).toThrow(/nouvelle révision/);
});
