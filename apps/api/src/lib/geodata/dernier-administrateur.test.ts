import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { AVERTISSEMENT_LIGNE_DE_COMMANDE, dernierAdministrateurGeoData } from "./dernier-administrateur.js";

it("rend la réponse de la base, et faux quand elle est vide ; un compte suspendu ou en suppression programmée ne compte pas", async () => {
  const query = vi.fn(async () => ({ rows: [{ dernier: true }] as { dernier: boolean }[] }));
  expect(await dernierAdministrateurGeoData({ query } as never, "a")).toBe(true);
  expect((query.mock.calls as unknown[][])[0]![1]).toEqual(["a"]);
  expect(String((query.mock.calls as unknown[][])[0]![0])).toMatch(/status = 'active' AND u\.deletion_requested_at IS NULL/);
  query.mockResolvedValueOnce({ rows: [] });
  expect(await dernierAdministrateurGeoData({ query } as never, "a")).toBe(false);
});

it("ligne de commande : l'avertissement précède le retrait, qui reste possible", () => {
  const cli = readFileSync(new URL("../../db/geodata-role.ts", import.meta.url), "utf8");
  expect(cli.indexOf("console.warn(AVERTISSEMENT_LIGNE_DE_COMMANDE)")).toBeGreaterThan(0);
  expect(cli.indexOf("console.warn(AVERTISSEMENT_LIGNE_DE_COMMANDE)")).toBeLessThan(cli.indexOf("DELETE FROM geodata_roles"));
  expect(AVERTISSEMENT_LIGNE_DE_COMMANDE).toMatch(/dernier administrateur GeoData/);
});
