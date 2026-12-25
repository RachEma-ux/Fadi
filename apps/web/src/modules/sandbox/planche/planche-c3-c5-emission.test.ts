import { afterEach, expect, it, vi } from "vitest";
import { requeteEmission } from "./planches-client";

afterEach(() => { vi.unstubAllGlobals(); });

it("borne la liste, le partage, la décision et la pièce figée au projet choisi", async () => {
  const appel = vi.fn(async (_adresse: string, _init: RequestInit) => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", appel);
  const base = "/sandbox/planches/emissions/projets/projet_1";
  await requeteEmission("projet_1", null);
  await requeteEmission("projet_1", null, { method: "POST" });
  await requeteEmission("projet_1", { piece: "a-b", operation: "decisions" }, { method: "POST" });
  await requeteEmission("projet_1", { piece: "a-b", operation: "archive" });
  await requeteEmission("projet_1", { piece: "a-b", operation: "contenu" });
  expect(appel.mock.calls.map(([url, init]) => [url, init.method ?? "GET"])).toEqual([
    [base, "GET"], [base, "POST"], [base + "/a-b/decisions", "POST"], [base + "/a-b/archive", "GET"], [base + "/a-b/contenu", "GET"],
  ]);
  for (const [, init] of appel.mock.calls) expect(init).toMatchObject({ credentials: "include", cache: "no-store", redirect: "error" });
});

it("ne sort pas de la route des émissions même en présence de segments relatifs ou encodés", async () => {
  const appel = vi.fn();
  vi.stubGlobal("fetch", appel);
  for (const id of ["", ".", "..", "../autre", "%2e%2e", "a/b", "a?x", "a#x"]) {
    await expect(requeteEmission(id, null)).rejects.toThrow(TypeError);
    await expect(requeteEmission("p", { piece: id, operation: "archive" })).rejects.toThrow(TypeError);
  }
  expect(appel).not.toHaveBeenCalled();
});
