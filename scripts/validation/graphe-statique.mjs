// Graphe des imports statiques d'un module du dépôt (V03, 21.12.2026). Seuls les imports qui chargent du code à
// l'exécution comptent : `import type`, les spécificateurs tous `type` et `import()` dynamique sont écartés, comme Vite
// les écarte du morceau du module. Les paquets `@parcours/*` sont suivis par leur champ `exports` ; un paquet npm est une
// feuille nommée `npm:<nom>`. Sert aux gardes de contenu des morceaux (Atelier sans Planche, entrée sans zod).
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs"];

function fichier(chemin) {
  const sansJs = chemin.replace(/\.(m?js|jsx)$/, "");
  for (const c of [chemin, ...EXTENSIONS.map((e) => sansJs + e), ...EXTENSIONS.map((e) => join(chemin, "index" + e))]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

function paquetParcours(specificateur) {
  const [, nom, sous] = specificateur.match(/^@parcours\/([^/]+)(?:\/(.+))?$/);
  for (const dossier of ["packages", "apps"]) {
    const pj = join(RACINE, dossier, nom, "package.json");
    if (!existsSync(pj)) continue;
    const { exports } = JSON.parse(readFileSync(pj, "utf8"));
    const cible = typeof exports === "string" && !sous ? exports : exports?.[sous ? `./${sous}` : "."];
    if (typeof cible !== "string") throw new Error(`graphe-statique : ${specificateur} absent des exports`);
    return join(RACINE, dossier, nom, cible);
  }
  throw new Error(`graphe-statique : paquet ${specificateur} introuvable`);
}

function importsExecutes(chemin) {
  const source = ts.createSourceFile(chemin, readFileSync(chemin, "utf8"), ts.ScriptTarget.Latest, false,
    chemin.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const sortie = [];
  for (const n of source.statements) {
    if (ts.isImportDeclaration(n)) {
      const c = n.importClause;
      if (c?.isTypeOnly) continue;
      const liaisons = c?.namedBindings;
      const tousTypes = c && !c.name && liaisons && ts.isNamedImports(liaisons) && liaisons.elements.length > 0 &&
        liaisons.elements.every((e) => e.isTypeOnly);
      if (!tousTypes) sortie.push(n.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && !n.isTypeOnly) {
      const e = n.exportClause;
      if (e && ts.isNamedExports(e) && e.elements.length > 0 && e.elements.every((x) => x.isTypeOnly)) continue;
      sortie.push(n.moduleSpecifier.text);
    }
  }
  return sortie;
}

/** Nœuds atteints : chemins relatifs à la racine du dépôt, et `npm:<nom>` pour les paquets externes. */
export function grapheStatique(entree) {
  const vus = new Set();
  const pile = [resolve(RACINE, entree)];
  while (pile.length) {
    const courant = pile.pop();
    const cle = relative(RACINE, courant);
    if (vus.has(cle)) continue;
    vus.add(cle);
    for (const spec of importsExecutes(courant)) {
      if (/\.(css|svg|png|json)(\?.*)?$/.test(spec) || spec.includes("?")) continue;
      if (spec.startsWith(".")) {
        const f = fichier(resolve(dirname(courant), spec));
        if (!f) throw new Error(`graphe-statique : ${spec} introuvable depuis ${cle}`);
        pile.push(f);
      } else if (spec.startsWith("@parcours/")) {
        pile.push(paquetParcours(spec));
      } else {
        vus.add(`npm:${spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]}`);
      }
    }
  }
  return vus;
}
