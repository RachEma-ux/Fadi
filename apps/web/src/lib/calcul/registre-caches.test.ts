import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";

const RACINE = fileURLToPath(new URL("../../../../../", import.meta.url));
const REGISTRE = "docs/workstreams/moteur-3d/ce-06/REGISTRE-CACHES.md";
const SECTION = "## 3. Inventaire des Map et WeakMap de module";
const EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const EXCLUSIONS = ["**/__tests__/**", "**/__fixtures__/**", "**/testing/**", "**/tests/**", "**/node_modules/**"];

function declarationsDeCache(source: ts.SourceFile): Map<ts.VariableDeclaration, string> {
  const declarations = new Map<ts.VariableDeclaration, string>();
  function ajouter(liste: ts.VariableDeclarationList): void {
    for (const d of liste.declarations) {
      if (ts.isIdentifier(d.name) && /cache/i.test(d.name.text)) declarations.set(d, d.name.text);
    }
  }
  // Un var déclaré dans un bloc de module reste visible hors du bloc.
  function releverVar(n: ts.Node): void {
    if (ts.isFunctionLike(n) || ts.isClassLike(n) || ts.isModuleDeclaration(n)) return;
    if (ts.isVariableDeclarationList(n)) {
      if (!(n.flags & ts.NodeFlags.BlockScoped)) ajouter(n);
    } else {
      ts.forEachChild(n, releverVar);
    }
  }
  for (const instruction of source.statements) {
    if (ts.isVariableStatement(instruction)) {
      if (!ts.getModifiers(instruction)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) ajouter(instruction.declarationList);
    } else {
      releverVar(instruction);
    }
  }
  return declarations;
}

function construitMap(expression: ts.Expression, types: ts.TypeChecker): boolean {
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression)
      || ts.isNonNullExpression(expression) || ts.isTypeAssertionExpression(expression)) {
    return construitMap(expression.expression, types);
  }
  if (ts.isConditionalExpression(expression)) {
    return construitMap(expression.whenTrue, types) || construitMap(expression.whenFalse, types);
  }
  if (ts.isBinaryExpression(expression)) {
    if (expression.operatorToken.kind === ts.SyntaxKind.CommaToken) return construitMap(expression.right, types);
    if (expression.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || expression.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
      return construitMap(expression.left, types) || construitMap(expression.right, types);
    }
    if (expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return construitMap(expression.right, types);
  }
  if (!ts.isNewExpression(expression)) return false;
  const constructeur = expression.expression;
  if (ts.isIdentifier(constructeur)) {
    return /^(Map|WeakMap)$/.test(constructeur.text) && !types.getSymbolAtLocation(constructeur);
  }
  return ts.isPropertyAccessExpression(constructeur) && ts.isIdentifier(constructeur.expression)
    && constructeur.expression.text === "globalThis" && /^(Map|WeakMap)$/.test(constructeur.name.text);
}

function inventorier(sources: ts.SourceFile[]): string[] {
  const fichiers = new Map(sources.map((source) => [resolve(source.fileName), source]));
  const options = { noLib: true, noResolve: true, allowJs: true, target: ts.ScriptTarget.Latest };
  const hote = ts.createCompilerHost(options);
  hote.getSourceFile = (fichier) => fichiers.get(resolve(fichier));
  const types = ts.createProgram([...fichiers.keys()], options, hote).getTypeChecker();
  const resultat = [];

  for (const source of sources) {
    const declarations = declarationsDeCache(source);
    const caches = new Set<string>();
    for (const [declaration, nom] of declarations) {
      if (declaration.initializer && construitMap(declaration.initializer, types)) caches.add(nom);
    }
    // Résoudre la déclaration visée par une écriture tardive, y compris dans une fonction avec des variables homonymes.
    function visiter(n: ts.Node): void {
      if (ts.isBinaryExpression(n) && ts.isIdentifier(n.left) && /cache/i.test(n.left.text)
          && (n.operatorToken.kind === ts.SyntaxKind.EqualsToken || n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken
            || n.operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken || n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandEqualsToken)) {
        const declaration = types.getSymbolAtLocation(n.left)?.valueDeclaration;
        if (declaration && ts.isVariableDeclaration(declaration)) {
          const nom = declarations.get(declaration);
          if (nom && construitMap(n.right, types)) caches.add(nom);
        }
      }
      ts.forEachChild(n, visiter);
    }
    visiter(source);
    const chemin = relative(RACINE, source.fileName).split(sep).join("/");
    for (const nom of caches) resultat.push(`${chemin} :: ${nom}`);
  }
  return resultat.sort();
}

function sourcesDuDepot(): ts.SourceFile[] {
  const sources = [];
  for (const dossier of ["apps", "packages"]) {
    const racine = join(RACINE, dossier);
    for (const entree of readdirSync(racine, { withFileTypes: true })) {
      if (!entree.isDirectory()) continue;
      for (const fichier of ts.sys.readDirectory(join(racine, entree.name, "src"), EXTENSIONS, EXCLUSIONS)) {
        if (/\.(?:d|test|spec|bench|stories)\.[cm]?[jt]sx?$/.test(fichier)) continue;
        const texte = readFileSync(fichier, "utf8");
        // Les deux noms doivent apparaître dans le fichier, sauf si un échappement Unicode peut les masquer.
        if (!/\\u/.test(texte) && (!/cache/i.test(texte) || !/\b(?:Map|WeakMap)\b/.test(texte))) continue;
        const source = ts.createSourceFile(fichier, texte, ts.ScriptTarget.Latest, true);
        if (declarationsDeCache(source).size) sources.push(source);
      }
    }
  }
  return sources;
}

test("repère les caches de module initialisés directement ou plus tard par le même symbole", () => {
  const fichier = "apps/exemple/src/cache.ts";
  const source = ts.createSourceFile(join(RACINE, fichier), `
    export const CACHE = new Map();
    let cacheDiffere: WeakMap<object, string> | undefined;
    let cacheSansInitialisation: Map<string, number>;
    if (true) { var cacheBloc = new Map(); }
    function construire() {
      cacheDiffere ??= new WeakMap();
      let cacheSansInitialisation: Map<string, number> | undefined;
      cacheSansInitialisation = new Map();
      const caCheLocal = new Map();
    }
    class Instance { private cache = new Map(); }
  `, ts.ScriptTarget.Latest, true);
  expect(inventorier([source])).toEqual([`${fichier} :: CACHE`, `${fichier} :: cacheBloc`, `${fichier} :: cacheDiffere`]);
});

// Le parcours des sources d'exécution et l'analyse TypeScript prennent plusieurs secondes sur le banc Cloud.
test("le registre recense exactement les Map et WeakMap de module nommées cache", { timeout: 15_000 }, () => {
  const lignes = readFileSync(join(RACINE, REGISTRE), "utf8").split(/\r?\n/);
  const debut = lignes.indexOf(SECTION);
  expect(debut, `Section absente dans ${REGISTRE}`).toBeGreaterThanOrEqual(0);
  const fin = lignes.findIndex((ligne, i) => i > debut && ligne.startsWith("## "));
  const inscrits = lignes.slice(debut + 1, fin < 0 ? lignes.length : fin).flatMap((ligne) => {
    const entree = /^\|\s*`((?:apps|packages)\/[^`]+)`\s*\|\s*`([^`]+)`\s*\|/.exec(ligne);
    return entree ? [`${entree[1]} :: ${entree[2]}`] : [];
  });
  expect(inventorier(sourcesDuDepot())).toEqual(inscrits);
});
