import { describe, expect, it } from "vitest";
import { absencesRelief, altitudePoint, type Executeur } from "./services.js";

describe("O50 : cause d'une altitude absente", () => {
  it("sans relief publié, tout point est hors de l'emprise, sans lecture en base", async () => {
    const ex = { query: async () => { throw new Error("lecture inattendue"); } } as unknown as Executeur;
    expect(await absencesRelief(ex, [], [[1, 2], [3, 4]])).toEqual(["hors-emprise", "hors-emprise"]);
    expect(await absencesRelief(ex, [{ bornes: [0, 0, 1, 1], srid: 4326 }], [])).toEqual([]);
    const vide = { query: async () => ({ rows: [] }) } as unknown as Executeur;
    const r = await altitudePoint(vide, null, 1, 2, "MNT");
    expect(r).toMatchObject({ disponible: false, altitude: null, etat: "hors-couverture", absence: "hors-emprise" });
    expect(!r.disponible && r.motif).toMatch(/^Hors de l'emprise/);
  });

  it("envoie le rectangle natif de chaque grille avec son repère et garde l'ordre des points", async () => {
    let args: unknown[] = [];
    const ex = { query: async (_: string, a: unknown[]) => { args = a; return { rows: [{ dedans: true }, { dedans: false }] }; } } as unknown as Executeur;
    expect(await absencesRelief(ex, [{ bornes: [2662500, 1210485, 2662520, 1210500], srid: 2056 }], [[8.2, 47], [9, 47.5]])).toEqual(["sans-donnee", "hors-emprise"]);
    expect(JSON.parse(args[0] as string)).toEqual([{ ouest: 2662500, sud: 1210485, est: 2662520, nord: 1210500, srid: 2056 }]);
    expect(args.slice(1)).toEqual([[8.2, 9], [47, 47.5]]);
  });
});
