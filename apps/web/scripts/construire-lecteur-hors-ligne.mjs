#!/usr/bin/env node
/**
 * Lecteur de la présentation hors ligne (cas 4, lot C2, volet P, étape 5, point 61) : construit après `vite build`, à
 * part de l'application, en un seul script sans import (IIFE) et sa feuille de style, dans `dist/hors-ligne/`. Le
 * panneau « Publier la présentation » les lit et les embarque dans le fichier .html remis en main propre, avec la
 * publication figée. La feuille ne garde que le bloc « Lecteur de présentation » de `sandbox.css` (marqueurs exigés :
 * leur absence fait échouer la construction plutôt que de livrer un lecteur sans style).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const racine = dirname(dirname(fileURLToPath(import.meta.url)));
const sortie = join(racine, "dist", "hors-ligne");
mkdirSync(sortie, { recursive: true });

await build({
  configFile: false,
  root: racine,
  logLevel: "warn",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  esbuild: { jsx: "automatic" },
  build: {
    outDir: sortie,
    emptyOutDir: false,
    copyPublicDir: false,
    minify: true,
    sourcemap: false,
    lib: { entry: join(racine, "src/modules/sandbox/presentation/lecteur-hors-ligne.tsx"), formats: ["iife"], name: "FadiLecteurHorsLigne", fileName: () => "lecteur-hors-ligne.js" },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const css = readFileSync(join(racine, "src/modules/sandbox/sandbox.css"), "utf8");
const debut = css.indexOf("/* Lecteur de présentation (cas 4");
const fin = css.indexOf("/* Ambiance et son par plan (cas 4");
if (debut < 0 || fin <= debut) throw new Error("sandbox.css : bloc « Lecteur de présentation » introuvable");
writeFileSync(join(sortie, "lecteur-hors-ligne.css"), css.slice(debut, fin));
console.log("lecteur hors ligne :", sortie);
