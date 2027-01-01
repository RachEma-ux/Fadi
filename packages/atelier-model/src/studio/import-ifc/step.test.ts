import { expect, it } from "vitest";
import { lireStep, schemasEntete } from "./step.js";

it("en-tête de commentaires jamais fermés : lu en temps linéaire", () => {
  const t0 = performance.now();
  expect(schemasEntete(`ISO-10303-21;HEADER;${"/*".repeat(1_000_000)}`)).toEqual([]);
  expect(schemasEntete(`ISO-10303-21;HEADER;FILE_SCHEMA(('IFC4'));${"/* ".repeat(500_000)}`)).toEqual(["IFC4"]);
  expect(() => lireStep(`ISO-10303-21;${"\n".repeat(1_000_000)}`)).toThrow("DATA");
  expect(performance.now() - t0).toBeLessThan(5_000);
});
