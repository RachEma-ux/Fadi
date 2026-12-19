import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const lire = (fichier: string) => readFileSync(new URL(fichier, import.meta.url), "utf8");

it("limite les études de Studio 05 au client API partagé et à la mémoire du composant", () => {
  const persistance = lire("./PersistanceEtude.tsx");

  expect(persistance).toContain('const API_ETUDES = "/studio05/api/studies";');
  expect(persistance).toContain('import { ApiError, apiRequest } from "../../../lib/api";');
  expect(persistance).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery)\b/);
  expect(persistance).not.toMatch(/["'`]\/projects(?:\/|["'`])/);
});
