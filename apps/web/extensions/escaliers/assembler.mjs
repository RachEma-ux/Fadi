/**
 * Assemble le paquet `fadi-addon/1` de l'extension « Escaliers » à partir de ses sources (fiche.json,
 * code.js, pages/). Le paquet assemblé est versionné à côté ; un test vérifie qu'il reste identique aux sources.
 *
 *   node apps/web/extensions/escaliers/assembler.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ici = (chemin) => fileURLToPath(new URL(chemin, import.meta.url));

export function calculPartage() {
  const chemin = ici("../../../../packages/sandbox-planche-model/src/escaliers-calcul-partage.ts");
  const { outputText } = ts.transpileModule(readFileSync(chemin, "utf8"), {
    fileName: "escaliers-calcul-partage.ts",
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, removeComments: true },
  });
  return 'var FadiEscaliersCalcul = (function (exports) {\n' + outputText + '\nreturn exports;\n})({});\n';
}

export function assembler() {
  const pages = {};
  for (const nom of readdirSync(ici("./pages")).sort()) pages[nom] = readFileSync(ici(`./pages/${nom}`), "utf8");
  return { format: "fadi-addon/1", fiche: JSON.parse(readFileSync(ici("./fiche.json"), "utf8")), code: calculPartage() + readFileSync(ici("./code.js"), "utf8"), pages };
}

export const texteDuPaquet = () => `${JSON.stringify(assembler(), null, 1)}\n`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(ici("./escaliers.fadi-addon.json"), texteDuPaquet());
  console.log("escaliers.fadi-addon.json écrit");
}
