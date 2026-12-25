// ESLint 9 (flat config) — analyse syntaxique seulement, sans information de type (tsc reste le contrôle de types).
// Objectif : 0 erreur sur l'existant ; les règles bruyantes sont en « warn » pour être résorbées progressivement.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import react from "eslint-plugin-react";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "docs/**",
      "analyses/**",
      "outils/**",
      "Studio/**",
      "Design/**",
      "Fadi Concept/**",
      "deploy/**",
      "ops/**",
      "apps/web/public/**",
    ],
  },
  {
    linterOptions: { reportUnusedDisableDirectives: "warn" },
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,mts,cts}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { "react-hooks": reactHooks, react },
    settings: { react: { version: "19" } },
    rules: {
      // Faux positifs sur l'existant : `useMaptilerKey` n'est pas un hook (simple fonction préfixée « use »), et les hooks
      // nommés en français (`utiliser…`) ne sont pas reconnus. En « warn » tant que ces noms ne sont pas revus.
      "react-hooks/rules-of-hooks": "warn",
      "react-hooks/exhaustive-deps": "warn",
      "react/no-danger": "warn",
      "no-console": "warn",
      "no-control-regex": "warn",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      // Règles de style ou de prudence avec des occurrences existantes : signalées, sans bloquer la CI.
      "prefer-const": "warn",
      "no-var": "warn",
      "no-useless-escape": "warn",
      "no-regex-spaces": "warn",
      "no-empty": "warn",
      "no-constant-condition": "warn",
      "no-constant-binary-expression": "warn",
      "no-unexpected-multiline": "warn",
      "no-redeclare": "warn",
      "no-dupe-keys": "warn",
      "no-loss-of-precision": "warn",
      "no-irregular-whitespace": ["warn", { skipStrings: true, skipComments: true, skipRegExps: true, skipTemplates: true, skipJSXText: true }],
      "@typescript-eslint/no-unused-expressions": "warn",
      "@typescript-eslint/ban-ts-comment": "warn",
      "@typescript-eslint/no-this-alias": "warn",
      "@typescript-eslint/no-non-null-asserted-optional-chain": "warn",
    },
  },
  {
    // TypeScript vérifie déjà les identifiants non définis (recommandation typescript-eslint).
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: { "no-undef": "off" },
  },
  {
    // Extensions de la Planche : scripts exécutés dans un bac à sable qui injecte ces objets globaux.
    files: ["apps/web/extensions/**/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: { planche: "readonly", fadi: "readonly", FadiEscaliersCalcul: "readonly", calculToitureRectangulaire: "readonly" },
    },
    // Scripts ES5 volontaires (`var`) : la règle n'a pas de sens ici.
    rules: { "no-var": "off" },
  },
  {
    // `journal` est une variable posée dans la page par la recette, lue dans `page.evaluate`.
    files: ["apps/web/e2e/geodata-source-qualification.mjs"],
    languageOptions: { globals: { journal: "readonly" } },
  },
);
