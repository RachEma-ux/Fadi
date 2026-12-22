import { expect, it } from "vitest";
import type { Executeur } from "./acces.js";
import { blocagesMobilite, isochroneNoeuds, type Liaison } from "./mobilite.js";

const arcs: Liaison[] = [
  { de: "A", vers: "B", duree: 40 }, { de: "A", vers: "C", duree: 5 },
  { de: "C", vers: "B", duree: 3 }, { de: "B", vers: "A", duree: 0 },
  { de: "B", vers: "D", depart: 107, duree: 1 },
  { de: "B", vers: "D", depart: 108, duree: 50 },
  { de: "B", vers: "D", depart: 110, duree: 12 },
  { de: "D", vers: "E", duree: 2 }, { de: "E", vers: "F", depart: 124, duree: 6 },
];

it("inclut le seuil, les temps d’attente et le transfert, ignore la course manquée", () => {
  for (const liste of [arcs, [...arcs].reverse()]) {
    expect(isochroneNoeuds(liste, "A", 100, 30)).toEqual(new Map([
      ["A", 0], ["B", 8], ["C", 5], ["D", 22], ["E", 24], ["F", 30],
    ]));
    expect(isochroneNoeuds(liste, "A", 100, 29)?.has("F")).toBe(false);
    expect(isochroneNoeuds(liste, "A", 100, 100)?.get("B")).toBe(8);
  }
});

it("respecte le sens, les durées nulles mesurées et les derniers départs", () => {
  expect(isochroneNoeuds(arcs, "F", 100, 60)).toEqual(new Map([["F", 0]]));
  expect(isochroneNoeuds(arcs, "B", 111, 0)).toEqual(new Map([["B", 0], ["A", 0]]));
  expect(isochroneNoeuds(arcs, "B", 111, 100)?.has("D")).toBe(false);
});

it("refuse les réseaux incomplets et les horloges invalides", () => {
  for (const duree of [null, NaN, Infinity, -1, 1.2]) {
    expect(isochroneNoeuds([...arcs, { de: "A", vers: "D", duree }], "A", 100, 20)).toBeNull();
  }
  expect(isochroneNoeuds(arcs, "absent", 100, 5)).toBeNull();
  expect(isochroneNoeuds(arcs, "A", Number.MAX_SAFE_INTEGER, 1)).toBeNull();
  expect(isochroneNoeuds([{ de: "A", vers: "B", duree: 3, depart: -1 }], "A", 0, 4)).toBeNull();
});

it("ne déduit aucun droit de calcul du registre et distingue une archive manquante", async () => {
  const preuve = { id: "MA-ROAD", statut: "candidate", droits: { calcul: "inconnu" } };
  const ex = { query: async () => ({ rows: [preuve] }) } as unknown as Executeur;
  const bilan = await blocagesMobilite(ex);
  expect(bilan).toHaveLength(5);
  expect(bilan.every(r => r.etat === "blocage qualifié" && r.valeur === null)).toBe(true);
  expect(bilan.find(r => r.id === preuve.id)?.preuve).toEqual(preuve);
  expect(bilan.find(r => r.id === "GL-MOBILITY")).toMatchObject({ preuve: null, motif: expect.stringContaining("archive") });
});
