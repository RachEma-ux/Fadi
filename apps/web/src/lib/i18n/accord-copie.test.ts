// Une seule règle d'accord : GeoData, autonome, ne voit pas atelier-model (independance.test.ts) et porte donc une copie
// conforme de accord() dans geodata-model. Les deux sources restent identiques octet pour octet.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const RACINE = fileURLToPath(new URL("../../../../../", import.meta.url));
const lire = (p: string) => readFileSync(`${RACINE}${p}`, "utf8");

it("accord() de geodata-model est la copie conforme de celle d'atelier-model (code et test)", () => {
  expect(lire("packages/geodata-model/src/accord.ts")).toBe(lire("packages/atelier-model/src/accord.ts"));
  expect(lire("packages/geodata-model/src/accord.test.ts")).toBe(lire("packages/atelier-model/src/accord.test.ts"));
});
