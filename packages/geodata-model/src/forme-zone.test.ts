import { describe, expect, it } from "vitest";
import { validerFormeZone } from "./forme-zone.js";
import { aireM2, distanceM as entre } from "./mesures.js";
import { pointGeographique } from "./coordonnees.js";

const centre = { lon: 2, lat: 45 };
const distanceM = ([a, b]: [[number, number], [number, number]]) => entre(pointGeographique(...a)!, pointGeographique(...b)!);
const lue = (v: unknown) => { const r = validerFormeZone(v); if (!r.ok) throw new Error(r.motif); return r; };

describe("forme déclarée d'une zone d'étude", () => {
  it("cercle : le rayon saisi est gardé, et chaque sommet du contour en est à cette distance", () => {
    const r = lue({ type: "cercle", centre, rayonM: 250, inconnu: "x" });
    expect(r.forme).toEqual({ type: "cercle", centre, rayonM: 250 });
    const [a] = r.geometrie.coordinates;
    expect(a!.at(-1)).toEqual(a![0]);
    for (const p of a!) expect(distanceM([[2, 45], [p[0], p[1]]])).toBeCloseTo(250, 0);
  });

  it("rectangle : les deux côtés saisis se retrouvent sur les axes du centre, et la surface est leur produit", () => {
    const r = lue({ type: "rectangle", centre, estOuestM: 180, nordSudM: 120 });
    const [a] = r.geometrie.coordinates;
    const o = a![0]!, e = a![2]!, n = a![3]!;
    expect(distanceM([[o[0], 45], [e[0], 45]])).toBeCloseTo(180, 1);
    expect(distanceM([[2, o[1]], [2, n[1]]])).toBeCloseTo(120, 1);
    expect(aireM2([a! as [number, number][]])).toBeCloseTo(180 * 120, -2);
  });

  it("refuse sans proposer : type, centre, dimension absente, nulle, texte ou hors bornes", () => {
    const refus = (v: unknown) => { const r = validerFormeZone(v); return r.ok ? "accepté" : r.refus; };
    expect(refus(null)).toBe("type");
    expect(refus({ type: "ellipse", centre, rayonM: 5 })).toBe("type");
    expect(refus({ type: "cercle", rayonM: 5 })).toBe("centre");
    expect(refus({ type: "cercle", centre: { lon: 2, lat: 90 }, rayonM: 5 })).toBe("centre");
    for (const rayonM of [undefined, 0, -5, "250", Number.NaN, 2_000_001]) expect(refus({ type: "cercle", centre, rayonM })).toBe("rayon");
    expect(refus({ type: "rectangle", centre, estOuestM: 100 })).toBe("cotes");
  });

  it("refuse une forme qui franchit l'antiméridien ou un pôle, au lieu de tracer un autre contour", () => {
    const refus = (v: unknown) => { const r = validerFormeZone(v); return r.ok ? "accepté" : r.refus; };
    expect(refus({ type: "cercle", centre: { lon: 179.999, lat: 0 }, rayonM: 500 })).toBe("etendue");
    expect(refus({ type: "rectangle", centre: { lon: 179.999, lat: 0 }, estOuestM: 500, nordSudM: 10 })).toBe("etendue");
    expect(refus({ type: "cercle", centre: { lon: 0, lat: 89.999 }, rayonM: 500 })).toBe("etendue");
    expect(refus({ type: "rectangle", centre: { lon: 0, lat: 89.999 }, estOuestM: 10, nordSudM: 500 })).toBe("etendue");
  });

  it("refuse un cercle qui franchit l’antiméridien entre deux sommets échantillonnés", () => {
    for (const signe of [-1, 1]) {
      const cercle = { type: "cercle", centre: { lon: signe * 178.728195, lat: 45 }, rayonM: 100_000 };
      expect(validerFormeZone(cercle)).toMatchObject({ ok: false, refus: "etendue" });
      expect(validerFormeZone({ ...cercle, centre: { lon: signe * 178.728, lat: 45 } }).ok).toBe(true);
    }
  });
});
