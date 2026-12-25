/**
 * Relecture de #927 (25.12.2026) : Dependabot ne monte jamais une version épinglée dans le groupe, une seule PR à la
 * fois, et la CI est rouge (pas « garde » verte) quand une PR du dépôt tourne sans la clé DB-3.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const racine = new URL("../../", import.meta.url);
const lire = (chemin) => readFileSync(new URL(chemin, racine), "utf8");
const config = lire(".github/dependabot.yml");

/** Dépendances externes épinglées à une version exacte dans un package.json du dépôt. */
function versionsExactes() {
  const fichiers = ["package.json"];
  for (const d of ["apps", "packages"]) for (const n of readdirSync(new URL(`${d}/`, racine))) {
    try { readFileSync(new URL(`${d}/${n}/package.json`, racine)); fichiers.push(`${d}/${n}/package.json`); } catch { /* pas un paquet */ }
  }
  const noms = new Set();
  for (const f of fichiers) {
    const p = JSON.parse(lire(f));
    for (const k of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"])
      for (const [nom, v] of Object.entries(p[k] ?? {})) if (/^\d/.test(v) && !nom.startsWith("@parcours/")) noms.add(nom);
  }
  return [...noms].sort();
}

/** Lignes « - "x" » de la liste exclude-patterns du groupe npm. */
function exclus() {
  const bloc = config.split("exclude-patterns:")[1]?.split("update-types:")[0] ?? "";
  return [...bloc.matchAll(/^\s+- "([^"]+)"$/gm)].map((m) => m[1]).sort();
}

test("#927 : chaque version épinglée du dépôt est hors du groupe (dont les six figées nommées à la relecture)", () => {
  const ex = exclus();
  for (const nom of ["web-ifc", "occt-wasm", "manifold-3d", "three", "maplibre-gl", "playwright"]) assert.ok(ex.includes(nom), nom);
  assert.deepEqual(versionsExactes().filter((n) => !ex.includes(n)), []);
});

test("#927 : une seule PR ouverte par écosystème, aucune étiquette inexistante, paquets internes jamais tirés du registre", () => {
  const limites = [...config.matchAll(/open-pull-requests-limit: (\d+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(limites, [1, 1, 1]);
  assert.doesNotMatch(config, /labels:/);
  assert.match(config, /dependency-name: "@parcours\/\*"/);
});

/** Script `run: |` de l'étape nommée de ci.yml, exécuté tel quel sous bash -eo pipefail. */
function etape(nom) {
  const lignes = lire(".github/workflows/ci.yml").split("\n");
  const i = lignes.findIndex((l) => l.trim() === `- name: ${nom}`);
  assert.ok(i >= 0, nom);
  const k = lignes.findIndex((l, j) => j > i && l === "        run: |");
  const corps = [];
  for (let m = k + 1; m < lignes.length && (lignes[m].startsWith("          ") || lignes[m].trim() === ""); m++) corps.push(lignes[m].slice(10));
  return corps.join("\n");
}
const jouer = (script, env) => {
  try { execFileSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], { stdio: "pipe", env: { PATH: process.env.PATH, ...env } }); return 0; }
  catch (e) { return e.status ?? 1; }
};

test("#927 : sans clé DB-3, rouge sur une PR du dépôt (Dependabot) et sur push ; admis seulement pour une PR de fork", () => {
  const script = etape("Clé DB-3 exigée hors PR de fork (essais avec base jamais verts sans avoir tourné)");
  const depot = "RachEma-ux/Fadi";
  assert.equal(jouer(script, { FADI_TEST_DB_SIGNING_KEY: "x", GITHUB_EVENT_NAME: "pull_request", DEPOT: depot, DEPOT_TETE: depot }), 0);
  assert.equal(jouer(script, { FADI_TEST_DB_SIGNING_KEY: "", GITHUB_EVENT_NAME: "pull_request", DEPOT: depot, DEPOT_TETE: depot }), 1);
  assert.equal(jouer(script, { FADI_TEST_DB_SIGNING_KEY: "", GITHUB_EVENT_NAME: "push", DEPOT: depot, DEPOT_TETE: "" }), 1);
  assert.equal(jouer(script, { FADI_TEST_DB_SIGNING_KEY: "", GITHUB_EVENT_NAME: "pull_request", DEPOT: depot, DEPOT_TETE: "" }), 1);
  assert.equal(jouer(script, { FADI_TEST_DB_SIGNING_KEY: "", GITHUB_EVENT_NAME: "pull_request", DEPOT: depot, DEPOT_TETE: "quelquun/Fadi" }), 0);
});

test("Dockerfile suivis : application et préprod ; node sans majeure, image Playwright liée au paquet épinglé, ops/ exclu", () => {
  const bloc = config.slice(config.indexOf("package-ecosystem: docker"));
  assert.ok(bloc.length > 0);
  const dossiers = JSON.parse(bloc.match(/directories: (\[[^\]]+\])/)[1]);
  const fichiers = execFileSync("git", ["-C", new URL(".", racine).pathname, "ls-files"], { encoding: "utf8" }).split("\n")
    .filter((f) => /(^|\/)([^/]*\.)?Dockerfile$/.test(f) && !f.startsWith("ops/"));
  for (const f of fichiers) {
    const dossier = f.includes("/") ? `/${f.slice(0, f.lastIndexOf("/"))}` : "/";
    assert.ok(dossiers.includes(dossier), `${f} : dossier ${dossier} non suivi`);
  }
  assert.match(bloc, /dependency-name: "node"\n\s+update-types: \["version-update:semver-major"\]/);
  assert.match(bloc, /dependency-name: "mcr\.microsoft\.com\/playwright"/);
  // L'image Playwright de la recette suit le paquet npm épinglé : même version, montées ensemble.
  const npm = JSON.parse(lire("apps/web/package.json")).devDependencies?.playwright ?? JSON.parse(lire("apps/web/package.json")).dependencies?.playwright;
  assert.match(lire("deploy/preprod/recette.Dockerfile"), new RegExp(`mcr\\.microsoft\\.com/playwright:v${npm.replace(/\./g, "\\.")}-`));
});
