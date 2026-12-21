/**
 * Assemble le paquet `fadi-addon/1` de l'extension « Toitures et combles » à partir de ses sources (fiche.json,
 * code.js, pages/). Le paquet assemblé est versionné à côté ; un test vérifie qu'il reste identique aux sources.
 *
 *   node apps/web/extensions/toitures/assembler.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ici = (chemin) => fileURLToPath(new URL(chemin, import.meta.url));

/** Le bac à sable ne résout pas d'import : le même calcul pur est compilé dans son paquet autonome. */
function geometrieCommune() {
  const src = readFileSync(ici("../../../../packages/sandbox-planche-model/src/toitures-rectangulaires.ts"), "utf8");
  return ts.transpileModule(src.replace(/^export /gm, ""), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, newLine: ts.NewLineKind.LineFeed },
  }).outputText;
}

export function assembler() {
  const pages = {};
  for (const nom of readdirSync(ici("./pages")).sort()) pages[nom] = readFileSync(ici(`./pages/${nom}`), "utf8");
  return { format: "fadi-addon/1", fiche: JSON.parse(readFileSync(ici("./fiche.json"), "utf8")), code: geometrieCommune() + "\n" + readFileSync(ici("./code.js"), "utf8"), pages };
}

export const texteDuPaquet = () => `${JSON.stringify(assembler(), null, 1)}\n`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(ici("./toitures.fadi-addon.json"), texteDuPaquet());
  console.log("toitures.fadi-addon.json écrit");
}
