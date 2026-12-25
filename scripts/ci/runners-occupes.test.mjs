/**
 * Occupation des runners (coordinateur, 25.12.2026) : petits jobs sur les runners légers hors PR de fork, et recette
 * e2e complète sur les lourds après chaque CI verte d'un push sur main, jamais après une PR, un rouge ou une CI planifiée.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const racine = new URL("../../", import.meta.url);
const lire = (chemin) => readFileSync(new URL(chemin, racine), "utf8");
const LEGER =
  "runs-on: ${{ vars.CI_RUNNER != '' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository) && vars.CI_RUNNER || 'ubuntu-latest' }}";

/** Bloc YAML d'un job (de sa ligne « nom: » à la ligne suivante de même indentation). */
function job(source, nom) {
  const lignes = source.split("\n");
  const debut = lignes.findIndex((l) => l === `  ${nom}:`);
  assert.ok(debut >= 0, `job ${nom} introuvable`);
  const fin = lignes.findIndex((l, i) => i > debut && /^ {2}[A-Za-z0-9_-]+:$/.test(l));
  return lignes.slice(debut, fin < 0 ? undefined : fin).join("\n");
}

test("l'aiguillage et la nature du diff tournent sur un runner léger, jamais pour une PR de fork", () => {
  for (const [fichier, nom] of [[".github/workflows/aiguillage-moyen.yml", "choisir"], [".github/workflows/ci.yml", "nature-du-diff"]]) {
    const bloc = job(lire(fichier), nom);
    assert.ok(bloc.includes(LEGER), `${fichier} ${nom} : runs-on attendu ${LEGER}`);
  }
  // nature-du-diff appelle node : setup-node exigé (node absent des runners auto-hébergés).
  assert.match(job(lire(".github/workflows/ci.yml"), "nature-du-diff"), /actions\/setup-node@v4/);
});

test("la recette complète suit seulement une CI verte d'un push sur main du dépôt", () => {
  const recette = lire(".github/workflows/recette-nuit.yml");
  assert.match(recette, /workflow_run:\n\s+workflows: \[CI\]\n\s+types: \[completed\]\n\s+branches: \[main\]/);
  const bloc = job(recette, "recette");
  for (const condition of [
    "github.event.workflow_run.conclusion == 'success'",
    "github.event.workflow_run.event == 'push'",
    "github.event.workflow_run.head_branch == 'main'",
    "github.event.workflow_run.head_repository.full_name == github.repository",
  ]) assert.ok(bloc.includes(condition), `condition manquante : ${condition}`);
  // Un run à la fois, jamais annulé ; nom lu par l'aiguillage.
  assert.match(recette, /concurrency:\n\s+group: recette-nuit-\$\{\{ github\.ref \}\}\n\s+cancel-in-progress: false/);
  assert.match(recette, /^name: Recette e2e de nuit$/m);
  assert.ok(lire(".github/workflows/aiguillage-moyen.yml").includes('select(.name == "Recette e2e de nuit")'));
  // Le nom du workflow suivi est bien celui de ci.yml.
  assert.match(lire(".github/workflows/ci.yml"), /^name: CI$/m);
});

/** Corps d'un job à partir de « strategy: » (services, env, étapes). */
function corpsDepuisStrategie(bloc) {
  const i = bloc.indexOf("\n    strategy:\n");
  assert.ok(i >= 0, "strategy: introuvable");
  // Les commentaires qui précèdent le job suivant ne font pas partie du corps.
  return bloc.slice(i).replace(/(\n {2}#[^\n]*|\n\s*)+$/, "");
}

test("la répétition DB-3 rejoue validate-api à l'identique, sur la seule branche fixe, un run à la fois", () => {
  const repetition = lire(".github/workflows/repetition-db3.yml");
  const ci = lire(".github/workflows/ci.yml");
  // Même corps que validate-api : une modification de l'un sans l'autre est rouge.
  assert.equal(corpsDepuisStrategie(job(repetition, "repetition-api")).trimEnd(), corpsDepuisStrategie(job(ci, "validate-api")).trimEnd());
  assert.match(repetition, /^on:\n {2}push:\n {4}branches: \[claude\/repetition-file\]\nconcurrency:/m);
  assert.match(repetition, /concurrency:\n\s+group: repetition-db3\n\s+cancel-in-progress: true/);
  // Seule la clé DB-3 est transmise, nommée ; jamais « secrets: inherit » ni d'autre secret.
  assert.doesNotMatch(repetition, /inherit/);
  const secrets = new Set(repetition.match(/secrets\.[A-Z0-9_]+/g));
  assert.deepEqual([...secrets], ["secrets.FADI_TEST_DB_SIGNING_KEY"]);
  assert.match(job(repetition, "repetition-api"), /runs-on: \$\{\{ vars\.CI_RUNNER && 'fadi-lourd' \|\| 'ubuntu-24\.04' \}\}/);
  // Main d'abord : les tranches attendent le job main-verte, qui exige chaque workflow push de la tête de main vert.
  assert.match(job(repetition, "repetition-api"), /\n {4}needs: main-verte\n/);
  const garde = job(repetition, "main-verte");
  assert.ok(garde.includes("event=push"), "main-verte doit lire les runs push de main");
  assert.ok(garde.includes("grep -Eqv '=completed/(success|skipped)$'"), "main-verte doit refuser tout run non vert");
  // Seul déclencheur : le push sur la branche fixe (aucune PR, aucun cron, aucun appel).
  assert.equal(repetition.split("\nconcurrency:")[0].split("\non:\n")[1], "  push:\n    branches: [claude/repetition-file]");
});
