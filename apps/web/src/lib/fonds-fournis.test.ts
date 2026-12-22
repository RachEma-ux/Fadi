import { afterEach, describe, expect, it, vi } from "vitest";
import { lireFondsFournis } from "./fonds-fournis";

afterEach(() => { vi.unstubAllGlobals(); });

describe("fonds fournis : une seule lecture en vol", () => {
  it("deux demandes simultanées font un seul appel ; une demande après réponse relit le serveur", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ fournisseurs: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([lireFondsFournis(), lireFondsFournis()]);
    expect(a).toEqual([]);
    expect(b).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await lireFondsFournis();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
