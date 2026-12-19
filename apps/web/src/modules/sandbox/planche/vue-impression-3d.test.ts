import { expect, it } from "vitest";
import { compterFacesParois } from "./vue-impression-3d";

it("compte une face fine à mesure partielle dans les deux catégories", () => {
  expect(compterFacesParois({
    ok: true,
    budget: { rayons: 2, tests: 4, accepte: true },
    objets: [{ chemin: [], nom: "Témoin", faces: [{ id: "face", mm: 10, rayons: 1, sansMesure: 1, fine: true }] }],
  })).toEqual({ fines: 1, inconnues: 0, partielles: 1 });
});

it("distingue une mesure complète d'une face entièrement sans mesure", () => {
  expect(compterFacesParois({
    ok: true,
    budget: { rayons: 4, tests: 16, accepte: true },
    objets: [{
      chemin: [],
      nom: "Témoin",
      faces: [
        { id: "complete", mm: 12, rayons: 2, sansMesure: 0, fine: false },
        { id: "inconnue", mm: null, rayons: 0, sansMesure: 2, fine: false },
      ],
    }],
  })).toEqual({ fines: 0, inconnues: 1, partielles: 0 });
});
