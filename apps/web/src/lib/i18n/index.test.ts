import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("./en.json");
  vi.resetModules();
});

it("ne charge pas le catalogue anglais en français et conserve le texte source si le chargement échoue", async () => {
  const chargement = vi.fn(() => { throw new Error("Catalogue non disponible"); });
  vi.doMock("./en.json", chargement);
  const { traduireTexteInterface } = await import("./index");
  expect(await traduireTexteInterface("Contrôles", "fr")).toBe("Contrôles");
  expect(chargement).not.toHaveBeenCalled();
  expect(await traduireTexteInterface("Contrôles", "en")).toBe("Contrôles");
  expect(chargement).toHaveBeenCalledOnce();
});
