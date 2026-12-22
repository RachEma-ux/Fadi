import { expect, it } from "vitest";
import { calculerTrajet, limiteArcs } from "./trajets-acces.js";
const edge = (a: string, b: string, m: number, s: number) => ({ noeud_depart: a, noeud_arrivee: b, mode: "marche", metres: m, duree_s: s });
const arcs = [edge("A", "B", 120, 20), edge("A", "C", 30, 25), edge("C", "B", 40, 25)];
it("distingue plus court et plus rapide", () => {
  expect(calculerTrajet(arcs, "A", "B", "marche", "distance-reseau")).toEqual({ valeur: 70, unite: "m" });
  expect(calculerTrajet(arcs, "A", "B", "marche", "temps-reseau")).toEqual({ valeur: 20, unite: "s" });
});
it("respecte orientation, nœuds isolés et accessibilité", () => {
  expect(calculerTrajet(arcs, "B", "A", "marche", "distance-reseau")).toEqual({ motif: "sans-chemin" });
  expect(calculerTrajet(arcs, "A", "B", "pmr", "distance-reseau")).toEqual({ motif: "acces-non-reference" });
  expect(calculerTrajet(arcs, "A", "I", "marche", "distance-reseau")).toEqual({ motif: "acces-non-reference" });
  expect(calculerTrajet(arcs, "I", "I", "marche", "distance-reseau")).toEqual({ motif: "acces-non-reference" });
  expect(calculerTrajet(arcs, "B", "B", "marche", "distance-reseau")).toEqual({ valeur: 0, unite: "m" });
});
it("refuse un temps manquant et une extraction tronquée", () => {
  expect(calculerTrajet([...arcs, { ...arcs[0], duree_s: null }], "A", "B", "marche", "temps-reseau")).toEqual({ motif: "impedance-incomplete" });
  expect(calculerTrajet(Array(limiteArcs + 1).fill(arcs[0]), "A", "B", "marche", "temps-reseau")).toEqual({ motif: "reseau-trop-grand" });
});
