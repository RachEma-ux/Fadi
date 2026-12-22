// Une seule règle d'accord : accord() est défini dans core-geometry, paquet sans dépendance que tous peuvent voir ;
// ailleurs, on l'importe ou on le réexporte, sans jamais le recopier.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { accord } from "@parcours/core-geometry/accord";
import { accord as accordAtelier } from "@parcours/atelier-model";
import { accord as accordGeodata } from "@parcours/geodata-model";

const RACINE = fileURLToPath(new URL("../../../../../", import.meta.url));

it("accord() n'a qu'une définition, celle de core-geometry", () => {
  expect(accordAtelier).toBe(accord);
  expect(accordGeodata).toBe(accord);
  const definitions = ["apps/web/src", "apps/api/src", "packages"].flatMap((d) => (readdirSync(`${RACINE}${d}`, { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("node_modules"))
    .filter((f) => /\baccord\s*=\s*\(n: number[^)]*\)[^=]*=>\s*`\$\{n\}/.test(readFileSync(`${RACINE}${d}/${f}`, "utf8")))
    .map((f) => `${d}/${f}`));
  expect(definitions).toEqual(["packages/core-geometry/src/accord.ts"]);
}, 60_000);
