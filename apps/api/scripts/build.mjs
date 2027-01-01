#!/usr/bin/env node
/**
 * Build de production de l'API : serveur ESM `dist/server.js`, ses lecteurs à part (IFC, STEP, nuages, contenus de projet) et la triangulation GeoData.
 *
 * Pourquoi un bundle et non `tsc` seul : `@parcours/domain-model` expose ses
 * sources TypeScript (`exports: "./src/index.ts"`), ce que `tsx`, Vite et
 * vitest chargent sans problème mais que `node dist/server.js` ne sait pas
 * résoudre. Jusqu'ici l'API se limitait donc à `import type` depuis le
 * modèle de domaine. Le moteur Harmonie, les KPI et la répartition
 * programmatique sont du code exécuté côté serveur (c'est lui qui fait
 * autorité) : on l'intègre au bundle, en laissant les dépendances npm
 * externes. `tsc --noEmit` reste la vérification de types (npm run
 * typecheck).
 */
import { build } from "esbuild";
import { readFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { recuperer } from "../../../scripts/geodata/donnees-lourdes.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
// P2-1 (D-177) : `occt-wasm` reste externe — son chargeur localise `occt-wasm.wasm` (binaire LGPL, remplaçable) à
// côté de lui dans node_modules ; intégré au bundle, il le chercherait à côté de dist/server.js.
// earcut (GDE-L11) est intégré au bundle du serveur et de son travailleur : l'image de production n'en dépend pas.
const external = [...Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((name) => !name.startsWith("@parcours/") && name !== "earcut"), "occt-wasm"];

// Données lourdes de GeoData, hors du suivi Git (X-343) : remises et vérifiées avant toute copie. Un fichier manquant
// arrête la construction : une image sans lui marquerait ses données « retirées » en base.
await recuperer();

mkdirSync(join(root, "dist"), { recursive: true });
await build({
  entryPoints: { server: join(root, "src/server.ts"), "sandbox-step.worker": join(root, "src/lib/sandbox-step.worker.ts"), "dessin-a-part.worker": join(root, "src/lib/dessin-a-part.worker.ts"), "atelier-lectures.worker": join(root, "src/lib/atelier-lectures.worker.ts"), "noyau-exact.worker": join(root, "src/lib/noyau-exact.worker.ts"), "quantites-a-part.worker": join(root, "src/lib/quantites-a-part.worker.ts"), "planche-c5-emission.worker": join(root, "src/lib/planche-c5-emission.worker.ts"), "geodata-triangulation.worker": join(root, "src/lib/geodata/triangulation.worker.ts"), "projet-contenus-lecture.worker": join(root, "src/lib/projet-contenus/lecture-isolee.worker.ts"), "calcul-agent.worker": join(root, "src/lib/calcul-agent.worker.ts") },
  outdir: join(root, "dist"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  external,
  // Les paquets de l'espace de travail sont des sources TypeScript : on les
  // résout vers leur fichier d'entrée pour qu'esbuild les compile.
  alias: {
    "@parcours/domain-model": join(root, "../../packages/domain-model/src/index.ts"),
    "@parcours/core-geometry/police-pdf": join(root, "../../packages/core-geometry/src/police-pdf.ts"), "@parcours/core-geometry/soleil": join(root, "../../packages/core-geometry/src/soleil.ts"), "@parcours/core-geometry": join(root, "../../packages/core-geometry/src/index.ts"),
    "@parcours/geometry-exact": join(root, "../../packages/geometry-exact/src/index.ts"),
    "@parcours/geodata-model": join(root, "../../packages/geodata-model/src/index.ts"),
  },
  logLevel: "info",
});

// Outils d'exploitation GeoData (ADR-GEODATA-02) contrôle des contraintes NOT VALID (BD-5, `node apps/api/dist/verifier-contraintes.js`) et rapport du verrou de
// l'Atelier (BD-9, `node apps/api/dist/atelier-mesures.js`) : bundles à côté du serveur, exécutables dans l'image de production
// comme `create-admin.mjs` (`node apps/api/dist/geodata-role.js …`, `node apps/api/dist/geodata-reference.js …`), sans
// tsx ni sources TypeScript. Mêmes dépendances externes que le serveur (pg, dotenv présents en production).
await build({
  // BD-9.1 : reprise des fichiers vers le stockage objet (`node apps/api/dist/fichiers-vers-objet.js`), @aws-sdk externe.
  // BD-9.6 : chargement des catalogues de données (`node apps/api/dist/catalogues-charger.js`).
  // Sonde de vie du travailleur terrain continu (`node apps/api/dist/terrain-sonde-vie.js`, sonde du service terrain-worker).
  entryPoints: { "geodata-role": join(root, "src/db/geodata-role.ts"), "geodata-reference": join(root, "src/db/import-reference.ts"), "geodata-terrain": join(root, "src/db/geodata-terrain.ts"), "verifier-contraintes": join(root, "src/db/verifier-contraintes.ts"), "fichiers-vers-objet": join(root, "src/db/fichiers-vers-objet.ts"), "catalogues-charger": join(root, "src/db/catalogues-charger.ts"), "atelier-mesures": join(root, "src/db/atelier-mesures.ts"), "contenus-montres-controle": join(root, "src/db/contenus-montres-controle.ts"), "terrain-sonde-vie": join(root, "src/db/terrain-sonde-vie.ts"), "unites-site-controle": join(root, "src/db/unites-site-controle.ts") },
  outdir: join(root, "dist"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  external,
  alias: { "@parcours/geodata-model": join(root, "../../packages/geodata-model/src/index.ts"), "@parcours/core-geometry/police-pdf": join(root, "../../packages/core-geometry/src/police-pdf.ts"), "@parcours/core-geometry/soleil": join(root, "../../packages/core-geometry/src/soleil.ts"), "@parcours/core-geometry": join(root, "../../packages/core-geometry/src/index.ts"), "@parcours/domain-model": join(root, "../../packages/domain-model/src/index.ts") },
  logLevel: "info",
});

// Les fichiers lus à l'exécution (schéma SQL, données du Parcours) ne sont
// pas des modules : copie à côté du bundle, aux chemins que
// `src/runtime-paths.ts` attend (dist/db/init.sql, dist/data/**).
for (const [from, to] of [
  ["src/db/init.sql", "dist/db/init.sql"],
  // BD-2 : migrations numérotées appliquées après la base de départ (db/schema-migrations.ts).
  ["src/db/migrations", "dist/db/migrations"],
  ["src/data", "dist/data"],
  // Fiches de source GeoData qualifiées (adresse, empreinte, licence, droits) : lues par dist/geodata-reference.js.
  ["../../docs/geodata/sources", "dist/geodata-sources"],
  // Fiches des jeux d'altitudes (terrain haute résolution, TER-02) : lues par dist/geodata-terrain.js.
  ["../../docs/geodata/terrain", "dist/geodata-terrain"],
  // Table des familles du catalogue thématique, chargée en base par la migration (lib/geodata/catalogue-reference.ts).
  ["../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", "dist/geodata-catalogue/GDE-L09-0-SOURCES.tsv"],
  // Police incorporée aux PDF de GeoData (GEO-108) : la même que celle des feuilles de la Planche, licence à côté.
  ["../web/public/polices/LiberationSans-Regular.ttf", "dist/polices/LiberationSans-Regular.ttf"],
  ["../web/public/licences/liberation-sans/OFL.txt", "dist/polices/OFL.txt"],
  ["../web/public/licences/liberation-sans/NOTICE.txt", "dist/polices/NOTICE.txt"],
]) {
  const src = join(root, from);
  if (!existsSync(src)) {
    console.error(`build: source manquante ${src}`);
    process.exit(1);
  }
  cpSync(src, join(root, to), { recursive: true });
  console.log(`copié ${from} -> ${to}`);
}

// Extensions du dépôt (28 novembre 2026) : les paquets `apps/web/extensions/<id>/<id>.fadi-addon.json`, déposés en base
// au démarrage et seuls admis à l'import (`src/lib/extensions-depot.ts`). Seuls les paquets assemblés sont copiés.
{
  const src = join(root, "../web/extensions");
  if (!existsSync(src)) {
    console.error(`build: source manquante ${src}`);
    process.exit(1);
  }
  const dest = join(root, "dist/extensions-depot");
  rmSync(dest, { recursive: true, force: true });
  let n = 0;
  for (const id of readdirSync(src).sort()) {
    const paquet = join(src, id, `${id}.fadi-addon.json`);
    if (!existsSync(paquet)) continue;
    mkdirSync(join(dest, id), { recursive: true });
    cpSync(paquet, join(dest, id, `${id}.fadi-addon.json`));
    n++;
  }
  console.log(`copié ${n} extension(s) du dépôt -> dist/extensions-depot`);
}
