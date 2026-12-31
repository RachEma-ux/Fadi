import { beforeEach, describe, expect, it, vi } from "vitest";

const pilote = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: { connect: async () => pilote } }));
const { transaction } = await import("./acces.js");

describe("transaction GeoData : connexion rendue ou fermée", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("rend la connexion après une réussite, et après une erreur annulée", async () => {
    pilote.query.mockResolvedValue({ rows: [] });
    await expect(transaction(async () => 7)).resolves.toBe(7);
    await expect(transaction(async () => { throw new Error("refus"); })).rejects.toThrow("refus");
    expect(pilote.query.mock.calls.map(([sql]) => sql).filter((sql) => sql === "COMMIT" || sql === "ROLLBACK")).toEqual(["COMMIT", "ROLLBACK"]);
    expect(pilote.release.mock.calls).toEqual([[undefined], [undefined]]);
  });

  it("ferme la connexion dont le retour arrière échoue, et garde l'erreur d'origine", async () => {
    const coupure = new Error("connexion coupée");
    pilote.query.mockImplementation(async (sql: string) => {
      if (sql === "ROLLBACK") throw coupure;
      return { rows: [] };
    });
    await expect(transaction(async () => { throw new Error("première erreur"); })).rejects.toThrow("première erreur");
    expect(pilote.release).toHaveBeenCalledExactlyOnceWith(coupure);
  });
});
