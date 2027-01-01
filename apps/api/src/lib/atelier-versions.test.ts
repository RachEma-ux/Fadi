import { describe, expect, it, vi } from "vitest";

vi.mock("../db/client.js", () => ({ db: {}, pool: {} }));
const { finDuPaquet } = await import("./atelier-versions.js");
const poids = (...mo: number[]) => mo.map((x) => ({ mo: x }));

describe("journal remonté par paquets", () => {
  it("une entrée lourde se lit seule, entre les légères qui la précèdent et celles qui la suivent", () => {
    const e = poids(0.1, 0.1, 36, 36, 0.1);
    expect([0, 2, 3, 4].map((i) => finDuPaquet(e, i))).toEqual([2, 3, 4, 5]);
  });

  it("un paquet ne dépasse ni 2 Mo une fois lu, ni 200 entrées", () => {
    expect(finDuPaquet(poids(1, 0.9, 0.2), 0)).toBe(2);
    expect(finDuPaquet(poids(...Array<number>(450).fill(0.001)), 200)).toBe(400);
  });
});
