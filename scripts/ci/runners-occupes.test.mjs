/**
 * Occupation des runners (coordinateur, 25.12.2026) : petits jobs sur les runners légers hors PR de fork, et recette
 * e2e complète sur les lourds après chaque CI verte d'un push sur main, jamais après une PR, un rouge ou une CI planifiée.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
  const corpsCi = corpsDepuisStrategie(job(ci, "validate-api")).trimEnd();
  const corpsBrut = corpsDepuisStrategie(job(repetition, "repetition-api"));
  // Seule exception avant les essais : PostgreSQL sans fsync (base jetable), retirée avant la comparaison.
  const sansFsync = /\n(?: {6}#[^\n]*\n)* {6}- name: PostgreSQL sans fsync \(base jetable de la répétition\)\n(?: {8}[^\n]*\n| {10}[^\n]*\n)+/;
  const bloc = corpsBrut.match(sansFsync)?.[0] ?? "";
  // Texte exact (commentaires retirés) : aucun autre réglage, variable d'environnement ni tolérance d'échec.
  const attendue = [
    "      - name: PostgreSQL sans fsync (base jetable de la répétition)",
    "        run: |",
    '          pg=$(docker ps -q --filter "ancestor=postgis/postgis:16-3.4")',
    '          docker exec "$pg" psql -v ON_ERROR_STOP=1 -U fadi -d fadi_test \\',
    '            -c "ALTER SYSTEM SET fsync = off" -c "ALTER SYSTEM SET synchronous_commit = off" \\',
    '            -c "ALTER SYSTEM SET full_page_writes = off" -c "SELECT pg_reload_conf()"',
    '          test "$(docker exec "$pg" psql -U fadi -d fadi_test -tAc "SHOW fsync")" = off',
  ].join("\n");
  assert.equal(bloc.split("\n").filter((l) => l && !/^ {6}#/.test(l)).join("\n"), attendue, "l'étape ne touche qu'à la durabilité de PostgreSQL");
  const corpsRepetition = corpsBrut.replace(sansFsync, "\n");
  assert.ok(corpsRepetition.startsWith(`${corpsCi}\n`), "le corps de la répétition doit commencer par celui de validate-api, à l'identique");
  // Seule étape ajoutée après la copie : le relevé des essais rouges, qui ne rougit jamais.
  const ajout = corpsRepetition.slice(corpsCi.length);
  assert.equal((ajout.match(/\n {6}- name: /g) ?? []).length, 1);
  assert.match(ajout, /node scripts\/ci\/rouges-vitest\.mjs /);
  assert.match(repetition, /^on:\n {2}push:\n {4}branches: \[claude\/project-thread-jhk8tw-repetition-file\]\nconcurrency:/m);
  assert.match(repetition, /concurrency:\n\s+group: repetition-db3\n\s+cancel-in-progress: true/);
  // Seule la clé DB-3 est transmise, nommée ; jamais « secrets: inherit » ni d'autre secret.
  assert.doesNotMatch(repetition, /inherit/);
  const secrets = new Set(repetition.match(/secrets\.[A-Z0-9_]+/g));
  assert.deepEqual([...secrets], ["secrets.FADI_TEST_DB_SIGNING_KEY"]);
  assert.match(job(repetition, "repetition-api"), /runs-on: \$\{\{ vars\.CI_RUNNER && 'fadi-lourd' \|\| 'ubuntu-24\.04' \}\}/);
  // Main d'abord : les tranches attendent le job main-verte, qui exige chaque workflow push de la tête de main vert.
  assert.match(job(repetition, "repetition-api"), /\n {4}needs: main-verte\n/);
  const garde = job(repetition, "main-verte");
  assert.match(garde, /runs-on: \$\{\{ vars\.CI_RUNNER && 'fadi-leger' \|\| 'ubuntu-latest' \}\}/, "l'attente de main ne prend jamais un lourd");
  // Attente bornée à 20 min, fin sans rouge et sans tranche lancée (coordinateur, 25.12).
  assert.match(garde, /for essai in \$\(seq 1 20\); do/);
  assert.match(garde, /timeout-minutes: 25\n/);
  assert.match(garde, /echo "jouer=non" >> "\$GITHUB_OUTPUT"\n[^\n]*\n[^\n]*Répétition non jouée, main pas encore verte/);
  assert.doesNotMatch(garde.slice(garde.indexOf("jouer=non")), /exit 1/, "la limite atteinte n'est jamais un rouge");
  assert.match(job(repetition, "repetition-api"), /\n {4}if: \$\{\{ needs\.main-verte\.outputs\.jouer == 'oui' \}\}\n/);
  // Aucune CI de main en cours ni en file au départ ; pendant la répétition, une CI de main qui arrive l'annule.
  assert.match(garde, /select\(\.name == "CI" and \.status != "completed"\)\] \| length/);
  const rendre = job(repetition, "rendre-lourds");
  assert.match(rendre, /runs-on: \$\{\{ vars\.CI_RUNNER && 'fadi-leger' \|\| 'ubuntu-latest' \}\}/);
  assert.match(rendre, /actions: write/);
  assert.match(rendre, /gh api -X POST "repos\/\$REPO\/actions\/runs\/\$RUN\/cancel"/);
  assert.doesNotMatch(job(repetition, "repetition-api"), /actions: write/, "seule la garde peut annuler");
  assert.ok(garde.includes("event=push&branch=main"), "main-verte doit lire les runs push de main, et seulement de main");
  assert.ok(garde.includes("grep -q '^CI='"), "main-verte doit attendre le run CI");
  assert.ok(garde.includes("grep -Eqv '=completed/(success|skipped)$'"), "main-verte doit refuser tout run non vert");
  // Seul déclencheur : le push sur la branche fixe (aucune PR, aucun cron, aucun appel).
  assert.equal(repetition.split("\nconcurrency:")[0].split("\non:\n")[1], "  push:\n    branches: [claude/project-thread-jhk8tw-repetition-file]");
});

/**
 * Aiguillage des jobs moyens joué pour de vrai, avec un faux `gh` qui sert un état des runs choisi (jq réel pour --jq).
 * Cas : lourds libres, GitHub saturé (attente bornée d'un lourd), lourds hors ligne, job long, recette, état illisible.
 */
function aiguiller({ runs = [], jobs = {}, panne = false, nombre = 2, debordement = false, evenement = "pull_request", reserves = 0, preVerification = false, repli = "ubuntu-24.04", runCourant = "999" }) {
  const dossier = mkdtempSync(join(tmpdir(), "aiguillage-"));
  const bloc = job(lire(".github/workflows/aiguillage-moyen.yml"), "choisir");
  const run = bloc.slice(bloc.indexOf("        run: |\n") + "        run: |\n".length).split("\n").map((l) => l.slice(10)).join("\n");
  writeFileSync(join(dossier, "etat.json"), JSON.stringify({ runs, jobs }));
  writeFileSync(join(dossier, "gh"), `#!/usr/bin/env bash
${panne ? "exit 1" : ""}
url="$2"; expr="$4"
if [[ "$url" == */jobs* ]]; then id=$(sed -E 's|.*/runs/([0-9]+)/jobs.*|\\1|' <<< "$url"); jq -r --arg id "$id" '.jobs[$id] // {jobs: []}' "${dossier}/etat.json" | jq -r "$expr"
else statut=$(sed -E 's|.*status=([a-z_]+).*|\\1|' <<< "$url"); jq -r --arg s "$statut" '{workflow_runs: [.runs[] | select(.status == $s)]}' "${dossier}/etat.json" | jq -r "$expr"; fi
`, { mode: 0o755 });
  const sortie = join(dossier, "sortie");
  writeFileSync(sortie, "");
  execFileSync("bash", ["-e", "-c", run], {
    env: { PATH: `${dossier}:${process.env.PATH}`, ACTIF: "true", CAPACITE: "2", NOMBRE: String(nombre), REPLI: repli, PRE_VERIFICATION: String(preVerification),
      SATURATION: "2", REPO: "o/d", GITHUB_OUTPUT: sortie, GITHUB_STEP_SUMMARY: "/dev/null",
      DEBORDEMENT: String(debordement), EVENEMENT: evenement, RESERVES: String(reserves), GITHUB_RUN_ID: String(runCourant) },
    stdio: ["ignore", process.env.DEBUG_AIG ? "inherit" : "ignore", process.env.DEBUG_AIG ? "inherit" : "ignore"],
  });
  return readFileSync(sortie, "utf8").trim();
}
const ilYa = (min) => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, "Z"); // format des dates GitHub
const lourd = (status, min) => ({ status, labels: ["self-hosted", "fadi-lourd"], created_at: ilYa(min), started_at: status === "in_progress" ? ilYa(min) : null });
const github = (status, min = 2) => ({ status, labels: ["ubuntu-24.04"], created_at: ilYa(min), started_at: null });

test("aiguillage : lourds libres, puis GitHub saturé avec attente bornée, sinon GitHub", () => {
  const pr = (jobs) => ({ runs: [{ id: 1, name: "CI", status: "in_progress" }], jobs: { 1: { jobs } } });
  assert.equal(aiguiller(pr([])), "runner=fadi-lourd");
  // Deux lourds pris par des jobs moyens récents, GitHub non saturé : GitHub.
  assert.equal(aiguiller(pr([lourd("in_progress", 3), lourd("in_progress", 3), github("queued")])), "runner=ubuntu-24.04");
  // GitHub saturé : on attend une vague de lourds.
  assert.equal(aiguiller(pr([lourd("in_progress", 3), lourd("in_progress", 3), github("queued"), github("queued")])), "runner=fadi-lourd");
  // Jobs GitHub en file depuis quelques secondes (ouverture d'une PR) : pas une saturation, GitHub.
  assert.equal(aiguiller(pr([lourd("in_progress", 3), lourd("in_progress", 3), github("queued", 0.1), github("queued", 0.1)])), "runner=ubuntu-24.04");
  // Plus d'une vague devant : GitHub.
  assert.equal(aiguiller(pr([lourd("in_progress", 3), lourd("in_progress", 3), lourd("queued", 1), github("queued"), github("queued")])), "runner=ubuntu-24.04");
  // Lourds hors ligne (job en file depuis 12 min) : GitHub.
  assert.equal(aiguiller(pr([lourd("queued", 12), lourd("in_progress", 3), github("queued"), github("queued")])), "runner=ubuntu-24.04");
  // Job long (20 min) sur un lourd : GitHub.
  assert.equal(aiguiller(pr([lourd("in_progress", 20), lourd("in_progress", 3), github("queued"), github("queued")])), "runner=ubuntu-24.04");
  // Répétition DB-3 sur les lourds : GitHub.
  const rep = { runs: [{ id: 1, name: "CI", status: "in_progress" }, { id: 2, name: "Répétition DB-3", status: "in_progress" }],
    jobs: { 1: { jobs: [github("queued"), github("queued")] }, 2: { jobs: [lourd("in_progress", 2), lourd("in_progress", 2)] } } };
  assert.equal(aiguiller(rep), "runner=ubuntu-24.04");
  // Recette de nuit en cours : GitHub même si GitHub sature.
  assert.equal(aiguiller({ runs: [{ id: 3, name: "Recette e2e de nuit", status: "in_progress" }], jobs: { 3: { jobs: [github("queued"), github("queued")] } } }), "runner=ubuntu-24.04");
  // État illisible : GitHub.
  assert.equal(aiguiller({ panne: true }), "runner=ubuntu-24.04");
});

test("débordement e2e : un lourd seulement pour une PR, GitHub saturé et un lourd libre à l'instant", () => {
  const pr = (jobs) => ({ runs: [{ id: 1, name: "CI", status: "in_progress" }], jobs: { 1: { jobs } } });
  const sature = [github("queued"), github("queued")];
  const d = (etat, o = {}) => aiguiller({ ...etat, debordement: true, nombre: 1, ...o });
  assert.equal(d(pr(sature)), "runner=fadi-lourd");
  // Un lourd occupé, l'autre libre : la tranche prend le libre.
  assert.equal(d(pr([lourd("in_progress", 3), ...sature])), "runner=fadi-lourd");
  // GitHub non saturé : GitHub, même avec les lourds libres.
  assert.equal(d(pr([github("queued")])), "runner=ubuntu-24.04");
  assert.equal(d(pr([])), "runner=ubuntu-24.04");
  // Les deux lourds pris : GitHub, jamais d'attente derrière un lourd.
  assert.equal(d(pr([lourd("in_progress", 3), lourd("queued", 1), ...sature])), "runner=ubuntu-24.04");
  // Lourd hors ligne (job en file sur un lourd depuis 12 min) : GitHub.
  assert.equal(d({ runs: [{ id: 1, name: "CI", status: "in_progress" }, { id: 2, name: "CI", status: "queued" }],
    jobs: { 1: { jobs: sature }, 2: { jobs: [lourd("queued", 12)] } } }), "runner=ubuntu-24.04");
  // Job long (20 min) sur l'autre lourd : GitHub.
  assert.equal(d(pr([lourd("in_progress", 20), ...sature])), "runner=ubuntu-24.04");
  // Lourd promis à Studio V1 et un lourd occupé ailleurs : GitHub.
  assert.equal(d(pr([lourd("in_progress", 3), ...sature]), { reserves: 1 }), "runner=ubuntu-24.04");
  // Push sur main, ou autre événement : GitHub.
  assert.equal(d(pr(sature), { evenement: "push" }), "runner=ubuntu-24.04");
  assert.equal(d(pr(sature), { evenement: "schedule" }), "runner=ubuntu-24.04");
  // Répétition DB-3 ou recette de nuit sur les lourds : GitHub.
  assert.equal(d({ runs: [{ id: 1, name: "CI", status: "in_progress" }, { id: 2, name: "Répétition DB-3", status: "in_progress" }],
    jobs: { 1: { jobs: sature }, 2: { jobs: [lourd("in_progress", 2)] } } }), "runner=ubuntu-24.04");
  assert.equal(d({ runs: [{ id: 3, name: "Recette e2e de nuit", status: "queued" }], jobs: { 3: { jobs: sature } } }), "runner=ubuntu-24.04");
  // Aiguillage en échec : GitHub.
  assert.equal(d({ panne: true }), "runner=ubuntu-24.04");
});

/**
 * Chaîne entière d'une PR (relecture du 25.12.2026) : Studio V1, puis la tranche débordée, puis l'image, chacun avec les
 * promesses des précédents ; un job placé sur un lourd apparaît aussitôt en file dans le run courant (pire cas de la
 * course relevée par le relecteur). `occupes` : lourds pris par d'autres runs ; `sature` : deux jobs GitHub en file depuis
 * 2 min dans le run courant ; `preverif` : une pré-vérification tient un lourd.
 */
function chaine({ occupes = 0, sature = false, preverif = false }) {
  const courant = [...(sature ? [github("queued"), github("queued")] : [])];
  const runs = [{ id: 5, name: "CI", status: "in_progress" }, { id: 2, name: "CI", status: "in_progress" }];
  const jobs = { 5: { jobs: courant }, 2: { jobs: Array.from({ length: occupes }, () => lourd("in_progress", 3)) } };
  if (preverif) { runs.push({ id: 3, name: "Pré-vérification d'une tête", status: "in_progress" }); jobs[3] = { jobs: [lourd("in_progress", 16)] }; }
  const place = (o) => {
    const r = aiguiller({ runs, jobs, nombre: 1, runCourant: 5, ...o }) === "runner=fadi-lourd";
    if (r) courant.push(lourd("queued", 0.05));
    return r;
  };
  const studio = place({});
  const e2e = place({ debordement: true, reserves: studio ? 1 : 0 });
  const image = place({ reserves: (studio ? 1 : 0) + (e2e ? 1 : 0) });
  return [studio, e2e, image].map((l) => (l ? "lourd" : "github")).join(" ");
}

test("chaîne Studio V1, tranche, image : un essai par état des runners (deux lourds)", () => {
  // Deux lourds libres : Studio V1 et l'image sur les lourds (avant P2-1, l'image partait chez GitHub dès que Studio V1
  // était créé) ; GitHub saturé, la tranche déborde et l'image attend une vague.
  assert.equal(chaine({}), "lourd github lourd");
  assert.equal(chaine({ sature: true }), "lourd lourd lourd");
  // Un lourd occupé : Studio V1 le prend ; GitHub saturé, l'image attend une vague, la tranche reste chez GitHub.
  assert.equal(chaine({ occupes: 1 }), "lourd github github");
  assert.equal(chaine({ occupes: 1, sature: true }), "lourd github lourd");
  // Deux lourds occupés : tout chez GitHub ; saturé, Studio V1 et l'image attendent une vague, jamais la tranche.
  assert.equal(chaine({ occupes: 2 }), "github github github");
  assert.equal(chaine({ occupes: 2, sature: true }), "lourd github lourd");
  // Pré-vérification sur un lourd : jamais comptée, la CI place comme si le lourd était libre (« ceder » le lui rend).
  assert.equal(chaine({ preverif: true }), chaine({}));
  assert.equal(chaine({ preverif: true, sature: true }), chaine({ sature: true }));
  assert.equal(chaine({ occupes: 1, preverif: true, sature: true }), chaine({ occupes: 1, sature: true }));
});

test("débordement e2e : seulement p2-b, seulement les PR, base sans fsync sur lourd", () => {
  const ci = lire(".github/workflows/ci.yml");
  const aig = job(ci, "aiguillage-e2e");
  assert.match(aig, /\n {4}needs: aiguillage\n/);
  assert.match(aig, /\n {6}nombre: 1\n/);
  assert.match(aig, /\n {4}if: \$\{\{ !cancelled\(\) && github\.event_name == 'pull_request' \}\}\n/);
  assert.match(aig, /\n {6}debordement: true\n/);
  assert.ok(aig.includes("reserves: ${{ needs.aiguillage.outputs.runner == 'fadi-lourd' && 1 || 0 }}"), "le lourd promis à Studio V1 est compté");
  const shard = job(ci, "e2e-shard");
  assert.match(shard, /\n {4}needs: \[reprise, nature-du-diff, aiguillage-e2e\]\n/);
  assert.match(shard, /\n {4}if: \$\{\{ !cancelled\(\) && /, "un aiguillage en échec ne saute jamais les tranches");
  const runsOn = shard.match(/\n {4}runs-on: (.*)\n/)[1];
  assert.equal(runsOn, "${{ inputs.recette_nuit && vars.CI_RUNNER && matrix.shard != 'parcours' && 'fadi-lourd' || (matrix.shard == 'p2-b' && needs.aiguillage-e2e.outputs.runner) || 'ubuntu-24.04' }}");
  assert.equal([...runsOn.matchAll(/matrix\.shard == '([a-z0-9-]+)'/g)].map((m) => m[1]).join(","), "p2-b");
  assert.match(shard, /- name: PostgreSQL sans fsync \(recette de nuit\)\n {8}if: \$\{\{ inputs\.recette_nuit \|\| runner\.environment == 'self-hosted' \}\}\n/);
});

test("relevé des essais rouges : essais, fichier rouge sans essai, rapport absent", async () => {
  const { rougesDuRapport } = await import("./rouges-vitest.mjs");
  const rapport = { testResults: [
    { name: "/r/apps/api/src/a.test.ts", status: "failed", assertionResults: [
      { status: "passed", fullName: "a ok" },
      { status: "failed", fullName: "a > rouge", failureMessages: ["\nAssertionError: attendu 2\n    at x"] },
      { status: "failed", fullName: "a > sur\ndeux lignes", failureMessages: ["x"] } ] },
    { name: "/r/apps/api/src/b.test.ts", status: "failed", message: "Hook timed out in 20000ms", assertionResults: [] },
    { name: "/r/apps/api/src/c.test.ts", status: "passed", assertionResults: [{ status: "passed", fullName: "c" }] },
  ] };
  assert.deepEqual(rougesDuRapport(rapport, "/r"), [
    { fichier: "apps/api/src/a.test.ts", essai: "a > rouge", message: "AssertionError: attendu 2" },
    { fichier: "apps/api/src/a.test.ts", essai: "a > sur deux lignes", message: "x" },
    { fichier: "apps/api/src/b.test.ts", essai: "(fichier)", message: "Hook timed out in 20000ms" },
  ]);
  const sortie = execFileSync("node", [fileURLToPath(new URL("./rouges-vitest.mjs", import.meta.url)), "/inexistant.json", "p7"], { encoding: "utf8" });
  assert.match(sortie, /^ROUGE-REPETITION\u241fp7\u241f\(rapport absent\)/);
  // Résumé impossible à écrire : jamais d'erreur (le verdict reste celui de la tranche).
  const rapportOk = join(mkdtempSync(join(tmpdir(), "rouges-")), "r.json");
  writeFileSync(rapportOk, JSON.stringify(rapport));
  execFileSync("node", [fileURLToPath(new URL("./rouges-vitest.mjs", import.meta.url)), rapportOk, "p7", "/inexistant/dossier/resume.md"], { encoding: "utf8" });
});

test("jobs moyens placés un par un : un lourd libre prend un job, le second compte le lourd promis", () => {
  const pr = (jobs) => ({ runs: [{ id: 1, name: "CI", status: "in_progress" }], jobs: { 1: { jobs } } });
  // Un seul lourd libre : demandés ensemble, les deux jobs partaient chez GitHub ; un par un, le premier le prend…
  assert.equal(aiguiller({ ...pr([lourd("in_progress", 3)]), nombre: 2 }), "runner=ubuntu-24.04");
  assert.equal(aiguiller({ ...pr([lourd("in_progress", 3)]), nombre: 1 }), "runner=fadi-lourd");
  // … et le second, qui compte le lourd promis, va chez GitHub (jamais deux jobs sur le même lourd).
  assert.equal(aiguiller({ ...pr([lourd("in_progress", 3)]), nombre: 1, reserves: 1 }), "runner=ubuntu-24.04");
  // Deux lourds libres : chacun le sien.
  assert.equal(aiguiller({ ...pr([]), nombre: 1, reserves: 1 }), "runner=fadi-lourd");
  const ci = lire(".github/workflows/ci.yml");
  assert.match(job(ci, "aiguillage"), /\n {6}nombre: 1(\n|$)/);
  const img = job(ci, "aiguillage-image");
  assert.match(img, /\n {4}needs: \[aiguillage, aiguillage-e2e\]\n/);
  assert.match(img, /\n {6}nombre: 1\n/);
  assert.match(img, /\n {4}if: \$\{\{ !cancelled\(\) && /, "une panne du premier aiguillage ne saute jamais l'image");
  assert.ok(img.includes("reserves: ${{ needs.aiguillage.outputs.runner == 'fadi-lourd' && (needs.aiguillage-e2e.outputs.runner == 'fadi-lourd' && 2 || 1) || (needs.aiguillage-e2e.outputs.runner == 'fadi-lourd' && 1 || 0) }}"),
    "les lourds promis à Studio V1 et à la tranche sont comptés");
  // Jobs lourds du run courant jamais comptés en plus des promesses (P2-1) ; ses jobs GitHub en file comptent.
  const courant = { runs: [{ id: 5, name: "CI", status: "in_progress" }], jobs: { 5: { jobs: [lourd("queued", 0.05)] } } };
  assert.equal(aiguiller({ ...courant, nombre: 1, reserves: 1, runCourant: 5 }), "runner=fadi-lourd");
  assert.equal(aiguiller({ ...courant, nombre: 1, reserves: 1, runCourant: 9 }), "runner=ubuntu-24.04", "un autre run compte toujours");
  assert.match(job(ci, "studio-v1-validation"), /runs-on: \$\{\{ needs\.aiguillage\.outputs\.runner \|\| 'ubuntu-24\.04' \}\}/);
  const image = job(ci, "image");
  assert.match(image, /\n {4}needs: \[aiguillage-image, nature-du-diff\]\n/);
  assert.match(image, /runs-on: \$\{\{ needs\.aiguillage-image\.outputs\.runner \|\| 'ubuntu-latest' \}\}/);
});

test("pré-vérification : un lourd seulement s'il est libre à l'instant, sinon sautée (jamais GitHub, jamais d'attente)", () => {
  const pr = (jobs) => ({ runs: [{ id: 1, name: "CI", status: "in_progress" }], jobs: { 1: { jobs } } });
  const p = (etat) => aiguiller({ ...etat, nombre: 1, preVerification: true, repli: "aucun", evenement: "workflow_dispatch" });
  assert.equal(p(pr([])), "runner=fadi-lourd");
  assert.equal(p(pr([lourd("in_progress", 3)])), "runner=fadi-lourd");
  // Deux lourds occupés, ou un lourd en file : sautée.
  assert.equal(p(pr([lourd("in_progress", 3), lourd("in_progress", 3)])), "runner=aucun");
  assert.equal(p(pr([lourd("in_progress", 3), lourd("queued", 1)])), "runner=aucun");
  // Lourd hors ligne (bloqué) : sautée.
  assert.equal(p(pr([lourd("queued", 12)])), "runner=aucun");
  // Une vraie CI attend chez GitHub (elle pourrait déborder sur les lourds) : sautée, même saturé.
  assert.equal(p(pr([github("queued")])), "runner=aucun");
  assert.equal(p(pr([github("queued"), github("queued")])), "runner=aucun");
  // Répétition DB-3 ou recette de nuit : sautée.
  assert.equal(p({ runs: [{ id: 3, name: "Recette e2e de nuit", status: "queued" }], jobs: { 3: { jobs: [] } } }), "runner=aucun");
  // État illisible : sautée.
  assert.equal(p({ panne: true }), "runner=aucun");
});

/** Script de la porte de la pré-vérification, joué avec un faux gh (droits et branches choisis). */
function porte({ branche, droit = "write", branches = { "claude/tete-moteur": "a".repeat(40) }, heure = "2000", panneDroits = false }) {
  const dossier = mkdtempSync(join(tmpdir(), "porte-"));
  const bloc = job(lire(".github/workflows/pre-verification.yml"), "porte");
  const run = bloc.slice(bloc.indexOf("        run: |\n") + "        run: |\n".length).split("\n").map((l) => l.slice(10)).join("\n");
  writeFileSync(join(dossier, "etat.json"), JSON.stringify({ droit, branches }));
  writeFileSync(join(dossier, "gh"), `#!/usr/bin/env bash
url="$2"; expr="$4"
if [[ "$url" == */permission ]]; then ${panneDroits ? "exit 1" : `jq -r '{permission: .droit}' "${dossier}/etat.json" | jq -r "$expr"`}
elif [[ "$url" == */branches/* ]]; then b=$(sed 's/%2F/\\//g' <<< "\${url#*/branches/}"); sha=$(jq -r --arg b "$b" '.branches[$b] // empty' "${dossier}/etat.json"); [ -n "$sha" ] || exit 1; jq -rn --arg s "$sha" '{commit: {sha: $s}}' | jq -r "$expr"
else exit 1; fi
`, { mode: 0o755 });
  writeFileSync(join(dossier, "date"), `#!/usr/bin/env bash\necho ${heure}\n`, { mode: 0o755 });
  const sortie = join(dossier, "sortie");
  writeFileSync(sortie, "");
  try {
    execFileSync("bash", ["-e", "-c", run], {
      env: { PATH: `${dossier}:${process.env.PATH}`, REPO: "o/d", BRANCHE: branche, ACTEUR: "x", GITHUB_OUTPUT: sortie, GITHUB_STEP_SUMMARY: "/dev/null" },
      stdio: ["ignore", "ignore", process.env.DEBUG_AIG ? "inherit" : "ignore"],
    });
  } catch { return "refus"; }
  return readFileSync(sortie, "utf8").trim();
}

test("pré-vérification : porte (branche de ce dépôt, écriture exigée, fenêtres réservées)", () => {
  assert.equal(porte({ branche: "claude/tete-moteur" }), `sha=${"a".repeat(40)}`);
  // Code de fork : refs/pull, SHA, étiquette ou branche absente du dépôt → refus.
  for (const branche of ["refs/pull/12/head", "refs/heads/claude/tete-moteur", "pull/12/head", "a".repeat(40), "../main", "-x", "claude/../main"])
    assert.equal(porte({ branche }), "refus", branche);
  // Acteur sans écriture, ou droits illisibles → refus.
  for (const droit of ["read", "triage", "none"]) assert.equal(porte({ branche: "claude/tete-moteur", droit }), "refus", droit);
  assert.equal(porte({ branche: "claude/tete-moteur", panneDroits: true }), "refus");
  for (const droit of ["admin", "maintain"]) assert.equal(porte({ branche: "claude/tete-moteur", droit }), `sha=${"a".repeat(40)}`);
  // Fenêtres réservées (heure de Zurich) → refus ; juste avant ou après → accepté.
  for (const heure of ["0115", "0144", "0315", "0444", "0530", "0559"]) assert.equal(porte({ branche: "claude/tete-moteur", heure }), "refus", heure);
  for (const heure of ["0114", "0145", "0314", "0445", "0529", "0600"]) assert.notEqual(porte({ branche: "claude/tete-moteur", heure }), "refus", heure);
});

test("pré-vérification : jamais par un fork ni sans écriture, aucun secret lisible par le code testé, jamais chez GitHub", () => {
  const w = lire(".github/workflows/pre-verification.yml");
  const declencheurs = w.slice(w.indexOf("\non:\n"), w.indexOf("\npermissions:\n"));
  assert.match(declencheurs, /^\non:\n {2}workflow_dispatch:\n/);
  for (const interdit of ["pull_request", "push:", "schedule", "workflow_run", "issue_comment", "repository_dispatch"])
    assert.ok(!declencheurs.includes(interdit), `déclencheur interdit : ${interdit}`);
  assert.ok(!/secrets\./.test(w), "aucun secret");
  assert.match(w, /\npermissions:\n {2}contents: read\n/);
  assert.ok(!/ubuntu-|windows-|macos-/.test(w.replace(/^#.*$/gm, "")), "jamais un runner GitHub");
  for (const nom of ["porte", "legers", "lourds"]) {
    const b = job(w, nom);
    assert.match(b, /\n {4}permissions:\n {6}contents: read\n/, `${nom} : contents: read seulement`);
    assert.ok(!b.includes("actions: write"), nom);
  }
  for (const nom of ["legers", "lourds"]) {
    const b = job(w, nom);
    assert.ok(b.includes("ref: ${{ needs.porte.outputs.sha }}"), `${nom} : SHA figé par la porte`);
    assert.ok(b.includes("persist-credentials: false"), `${nom} : jeton jamais laissé dans .git`);
    assert.ok(!b.includes("GH_TOKEN") && !b.includes("github.token"), `${nom} : aucun jeton donné au code testé`);
  }
  const ceder = job(w, "ceder");
  assert.match(ceder, /\n {6}actions: write\n/);
  assert.ok(!ceder.includes("uses:") && !ceder.includes("checkout"), "ceder ne récupère jamais le code testé");
  assert.match(job(w, "porte"), /if: \$\{\{ github\.repository == 'RachEma-ux\/Fadi' && vars\.CI_RUNNER != '' \}\}/);
  const aig = job(w, "aiguillage");
  assert.ok(aig.includes("pre_verification: true") && aig.includes("github: aucun"));
  assert.ok(job(w, "lourds").includes("if: ${{ needs.aiguillage.outputs.runner == 'fadi-lourd' }}"));
  assert.match(w, /\nconcurrency:\n {2}group: pre-verification\n {2}cancel-in-progress: false\n/);
});

/** Barrière « main d'abord », jouée avec un faux gh (runs de main choisis) et un faux sleep. */
function barriere({ derniere = "success", runs = [], jobs = {}, panne = false, attenteMax = 600 }) {
  const dossier = mkdtempSync(join(tmpdir(), "barriere-"));
  const bloc = job(lire(".github/workflows/ci.yml"), "main-d-abord");
  const run = bloc.slice(bloc.indexOf("        run: |\n") + "        run: |\n".length).split("\n").map((l) => l.slice(10)).join("\n");
  writeFileSync(join(dossier, "etat.json"), JSON.stringify({ derniere, runs, jobs }));
  writeFileSync(join(dossier, "gh"), `#!/usr/bin/env bash
${panne ? "exit 1" : ""}
url="$2"; expr="$4"
if [[ "$url" == */jobs* ]]; then id=$(sed -E 's|.*/runs/([0-9]+)/jobs.*|\\1|' <<< "$url"); jq -r --arg id "$id" '.jobs[$id] // {jobs: []}' "${dossier}/etat.json" | jq -r "$expr"
elif [[ "$url" == *status=completed* ]]; then jq -r '{workflow_runs: [{name: "CI", conclusion: .derniere}]}' "${dossier}/etat.json" | jq -r "$expr"
else statut=$(sed -E 's|.*status=([a-z_]+).*|\\1|' <<< "$url"); jq -r --arg s "$statut" '{workflow_runs: [.runs[] | select(.status == $s)]}' "${dossier}/etat.json" | jq -r "$expr"; fi
`, { mode: 0o755 });
  writeFileSync(join(dossier, "sleep"), "#!/usr/bin/env bash\necho dort >> \"$(dirname \"$0\")/sommes\"\n", { mode: 0o755 });
  const sortie = execFileSync("bash", ["-e", "-c", run.replace('debut=$(date +%s)', `debut=$(date +%s); ATTENTE_MAX=${attenteMax}`)], {
    env: { PATH: `${dossier}:${process.env.PATH}`, REPO: "o/d" }, encoding: "utf8", timeout: 20_000,
  });
  return sortie.trim().split("\n").at(-1);
}

test("main d'abord : une PR attend tant qu'un job de main attend GitHub, jamais bloquante", () => {
  const main = (status, jobs) => ({ runs: [{ id: 7, status }], jobs: { 7: { jobs } } });
  assert.equal(barriere({}), "aucun job de main en attente : la PR part");
  assert.equal(barriere(main("in_progress", [github("in_progress")])), "aucun job de main en attente : la PR part");
  // Job de main en file chez GitHub depuis 2 min : la PR attend, jusqu'à la borne.
  assert.equal(barriere({ ...main("in_progress", [github("queued", 2)]), attenteMax: 0 }), "attente écoulée : la PR part");
  // En file depuis 5 s seulement (ouverture du run) : pas d'attente.
  assert.equal(barriere(main("queued", [github("queued", 0.08)])), "aucun job de main en attente : la PR part");
  // Main rouge : la PR peut la réparer, aucune attente même avec un job de main en file.
  assert.equal(barriere({ derniere: "failure", ...main("in_progress", [github("queued", 2)]) }), "main rouge : aucune attente");
  // État illisible : la PR part.
  assert.equal(barriere({ panne: true }), "état illisible : la PR part");
  // Main rouge autrement qu'en « failure » (relecture du 25.12.2026, P3) : aucune attente.
  for (const derniere of ["timed_out", "startup_failure", "action_required"]) assert.equal(barriere({ derniere, ...main("in_progress", [github("queued", 2)]) }), "main rouge : aucune attente", derniere);
  // Dernière CI annulée : pas un rouge, la PR attend comme d'habitude.
  assert.equal(barriere({ derniere: "cancelled", ...main("in_progress", [github("queued", 2)]), attenteMax: 0 }), "attente écoulée : la PR part");
  // CI de main en cours avec un job déjà rouge : aucune attente ; un job rouge d'un autre workflow ne compte pas.
  const rouge = { ...github("completed"), conclusion: "failure" };
  assert.equal(barriere({ runs: [{ id: 7, name: "CI", status: "in_progress" }], jobs: { 7: { jobs: [rouge, github("queued", 2)] } } }), "main rouge : aucune attente");
  assert.equal(barriere({ runs: [{ id: 7, name: "Architecture", status: "in_progress" }], jobs: { 7: { jobs: [rouge, github("queued", 2)] } }, attenteMax: 0 }), "attente écoulée : la PR part");
  const ci = lire(".github/workflows/ci.yml");
  const b = job(ci, "main-d-abord");
  assert.match(b, /\n {4}continue-on-error: true\n/, "la barrière ne peut pas rougir la PR");
  assert.match(b, /\n {10}ATTENTE_MAX: 180\n/, "attente bornée à 3 min (légers partagés avec main)");
  assert.ok(b.includes("actions/workflows/ci.yml/runs?branch=main&event=push&status=completed&per_page=1"), "dernière CI lue sur le workflow CI lui-même");
  assert.match(b, /\n {4}if: \$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.head\.repo\.full_name == github\.repository && vars\.CI_RUNNER != '' \}\}\n/);
  assert.match(b, /\n {4}runs-on: \$\{\{ vars\.CI_RUNNER \}\}\n/, "sur un léger, aucune place GitHub prise");
  assert.ok(!b.includes("checkout") && !b.includes("actions: write"));
  const r = job(ci, "reprise");
  assert.match(r, /\n {4}needs: main-d-abord\n/);
  assert.match(r, /\n {4}if: \$\{\{ !cancelled\(\) && github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' \}\}\n/,
    "sautée sur main, la barrière ne saute jamais la reprise");
  // Tous les jobs lourds de la PR attendent la reprise, donc la barrière.
  for (const nom of ["validate-noyau", "validate-api", "e2e-shard", "studio-v1-validation"]) assert.match(job(ci, nom), /needs: (reprise|\[.*reprise.*\])\n/, nom);
});
