/**
 * Génère `apps/web/src/modules/atelier/icones/donnees.ts` : nœuds SVG des seules icônes de l'Atelier. À relancer après tout
 * changement de `noms.ts` ou d'un dessin ; `icones.test.ts` refuse un fichier périmé.
 *
 *   npx tsx apps/web/scripts/generer-icones-atelier.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { texteDonnees } from "../src/modules/atelier/icones/construction";

const MODULES = join(dirname(fileURLToPath(import.meta.url)), "../src/modules");
const tabler = join(dirname(createRequire(import.meta.url).resolve("@tabler/icons/outline/x.svg")), "../..");
const lire = (f: string) => JSON.parse(readFileSync(join(tabler, f), "utf8"));
const dessins = Object.fromEntries(
  ["sandbox/pictogrammes/sur-mesure", "atelier/icones/sur-mesure"].flatMap((d) => readdirSync(join(MODULES, d)).map((f) => [f.slice(0, -4), readFileSync(join(MODULES, d, f), "utf8")])),
);
writeFileSync(join(MODULES, "atelier/icones/donnees.ts"), texteDonnees(lire("tabler-nodes-outline.json"), dessins, lire("package.json").version));
