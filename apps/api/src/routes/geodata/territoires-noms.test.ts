/** La colonne calculée des noms (migration 0198) et la recherche d'un lieu doivent comparer les noms de la même façon. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

vi.mock("../../db/client.js", () => ({ pool: {}, db: {} }));
import { COMPARE, NOMS_COMPARES } from "./territoires.js";

const migration = (nom: string) => readFileSync(new URL(`../../db/migrations/${nom}`, import.meta.url), "utf8");

it("la colonne `noms_compares` a l'expression de NOMS_COMPARES : la changer demande une nouvelle migration", () => {
  expect(migration("0198_geodata_objets_noms.sql")).toContain(`ADD COLUMN noms_compares text GENERATED ALWAYS AS (${NOMS_COMPARES}) STORED;`);
  expect(NOMS_COMPARES).toContain(COMPARE("nom"));
  expect(migration("0202_geodata_objets_noms_idx.concurrent.sql")).toContain("USING gin (noms_compares gin_trgm_ops)");
});
