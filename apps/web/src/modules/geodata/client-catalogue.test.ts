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

it("lecture d'une version : deux lectures contradictoires du même couple sont gardées toutes deux, dans les deux ordres", async () => {
  const refus = { id: "x", version: { id: "v2", droits: { tuiles: "refuse" } } };
  const accord = { id: "x", version: { id: "v2", droits: { tuiles: "autorise" } } };
  for (const ordre of [[refus, accord], [accord, refus]]) {
    let n = 0;
    vi.stubGlobal("fetch", async () => Response.json(n++ === 0 ? { couches: [ordre[0]], suivant: 1 } : { couches: [ordre[1], ordre[1]], suivant: null }));
    const r = await api.catalogue("", "v2");
    expect(r.couches).toHaveLength(2);
  }
});
