import { afterEach, expect, it, vi } from "vitest";
import { api } from "./client.js";

afterEach(() => { vi.unstubAllGlobals(); });

it("lit toutes les pages du catalogue avec la même recherche et version", async () => {
  const appels: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    appels.push(url);
    const page = appels.length === 1
      ? { couches: [{ id: "a" }, { id: "b" }], suivant: 2 }
      : { couches: [{ id: "b" }, { id: "c" }], suivant: null };
    return Response.json(page);
  });
  const resultat = await api.catalogue("maroc", "version-test");
  expect(resultat.couches.map((c) => c.id)).toEqual(["a", "b", "c"]);
  expect(appels).toEqual([
    "/geodata/api/catalogue?q=maroc&version=version-test",
    "/geodata/api/catalogue?q=maroc&version=version-test&debut=2",
  ]);
});
