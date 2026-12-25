import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cheminAdmis, cheminsDuDiff, DOSSIERS, FICHIERS, verdict } from "./documentation-seule.mjs";

const racine = new URL("../../", import.meta.url).pathname;

test("F7R-003 : la liste validée — trois dossiers et cinq fichiers nommés un par un", () => {
  assert.deepEqual([...DOSSIERS], ["analyses/", "docs/audits/", "docs/projets/"]);
  assert.deepEqual([...FICHIERS], ["docs/architecture-guards.md", "docs/atelier-cahier-des-charges.md", "docs/exploitation-fadi-cloud.md", "docs/pilotage-cockpit-r3.md", "docs/pilotage-cockpit-r4.md"]);
});

test("F7R-003 : seuls des .md de la liste sont admis ; tout le reste joue la CI complète", () => {
  for (const c of ["analyses/suivi/x.md", "analyses/a/b/c.md", "docs/audits/a.md", "docs/projets/p/q.md", "docs/pilotage-cockpit-r4.md"]) assert.equal(cheminAdmis(c), true, c);
  for (const c of [
    "analyses/suivi/x.csv", "analyses/x.MD", "docs/workstreams/geodata/STATUS.md", "docs/continuity/README.md", "docs/studio/a.md",
    "docs/geodata/sources/a.md", "docs/atelier/decisions.md", "docs/planche/analyses/RELEVE-SERIE-18.md", "docs/migration/matrix.md",
    "docs/ai-team/a.md", "docs/architecture.md", "docs/deploiement.md", "AGENTS.md", "CLAUDE.md", "README.md",
    ".github/workflows/ci.yml", "scripts/ci/documentation-seule.mjs", "analyses/../apps/web/x.md", "/analyses/x.md", "analyses\\x.md",
    "analyses//x.md", "./analyses/x.md", "", "analyses",
  ]) assert.equal(cheminAdmis(c), false, c);
});

test("F7R-003 : liste vide ou illisible = CI complète ; un seul chemin hors liste suffit", () => {
  assert.equal(verdict([]).seule, false);
  assert.equal(verdict(null).seule, false);
  assert.equal(verdict(["analyses/a.md", "docs/audits/b.md"]).seule, true);
  const v = verdict(["analyses/a.md", ".github/workflows/ci.yml"]);
  assert.equal(v.seule, false);
  assert.deepEqual(v.hors, [".github/workflows/ci.yml"]);
});

test("F7R-003 : diff lu sans renommages (un déplacement compte par ses deux chemins) ; base invalide ou git en échec = illisible", () => {
  let args = null;
  const faux = (cmd, a) => { args = [cmd, ...a]; return Buffer.from("docs/workstreams/x.md\0analyses/x.md\0"); };
  assert.deepEqual(cheminsDuDiff("a".repeat(40), faux), ["docs/workstreams/x.md", "analyses/x.md"]);
  assert.deepEqual(args, ["git", "diff", "--no-renames", "--name-only", "-z", "a".repeat(40), "HEAD"]);
  assert.equal(cheminsDuDiff("HEAD~1", faux), null);
  assert.equal(cheminsDuDiff("b".repeat(40), () => { throw new Error("base absente"); }), null);
});

test("F7R-003 : un vrai déplacement hors liste vers la liste garde l'ancien chemin (git --no-renames)", () => {
  const d = mkdtempSync(join(tmpdir(), "doc-seule-"));
  const g = (...a) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" });
  g("init", "-q");
  mkdirSync(join(d, "docs/studio"), { recursive: true });
  writeFileSync(join(d, "docs/studio/a.md"), "contenu stable\n".repeat(20));
  g("add", "-A"); g("commit", "-qm", "base");
  const base = g("rev-parse", "HEAD").trim();
  mkdirSync(join(d, "analyses"), { recursive: true });
  g("mv", "docs/studio/a.md", "analyses/a.md"); g("commit", "-qm", "déplacement");
  const chemins = cheminsDuDiff(base, (cmd, a) => execFileSync(cmd, ["-C", d, ...a.slice(0)]));
  assert.deepEqual([...chemins].sort(), ["analyses/a.md", "docs/studio/a.md"]);
  assert.equal(verdict(chemins).seule, false);
  rmSync(d, { recursive: true, force: true });
});

test("F7R-003 : aucun code, essai, script ni workflow ne cite un chemin de la liste (sinon il sortirait de la liste)", () => {
  // Chemin du dépôt seulement : précédé d'un début de ligne, d'un guillemet ou d'un blanc (une route « /analyses/:id »,
  // « ../modules/analyses/ » ou un lien vers GitHub ne sont pas des lectures du fichier).
  const motifs = [...DOSSIERS, ...FICHIERS];
  const trouves = [];
  for (const m of motifs) {
    let sortie = "";
    try {
      sortie = execFileSync("git", ["-C", racine, "grep", "-n", "-E", `(^|[^A-Za-z0-9_./-])${m.replace(/[.]/g, "\\.")}`, "--", "*.ts", "*.tsx", "*.mjs", "*.mts", "*.js", "*.cjs", "*.py", "*.sh", "*.json", "*.yml", "*.yaml", "Dockerfile", ":!docs/**", ":!analyses/**", ":!scripts/ci/documentation-seule.mjs", ":!scripts/ci/documentation-seule.test.mjs"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    } catch (e) {
      if (e.status !== 1) throw e;
    }
    for (const l of sortie.split("\n").filter(Boolean)) {
      const code = l.replace(/^[^:]+:\d+:/, "").trim();
      // Commentaires (renvoi à une maquette, à une analyse) : rien n'y est lu.
      if (/^(\/\/|\*|\/\*\*?|#)/.test(code)) continue;
      // Clés de module des tables d'interface (« "web:analyses/AnalysesModule.tsx" », pluriels-exceptions.ts) : un
      // fichier sous apps/web/src/modules, pas le dossier analyses/ du dépôt. Une lecture « "$BASE:analyses/…" » reste vue.
      const sansCles = code.replace(/"(web|api):[A-Za-z0-9_./-]+"/g, '""');
      if (!new RegExp(`(^|[^A-Za-z0-9_./-])${m.replace(/[.]/g, "\\.")}`).test(sansCles)) continue;
      trouves.push(l.slice(0, 200));
    }
  }
  assert.deepEqual(trouves, []);
});

test("F7R-003 : ci.yml — tests API, tranches e2e et image dépendent de nature-du-diff ; les agrégateurs relisent avec la règle de la base", () => {
  const ci = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const job = (nom) => { const i = ci.indexOf(`\n  ${nom}:\n`); assert.ok(i >= 0, nom); const j = ci.slice(i + 1).search(/\n  [a-z0-9-]+:\n/); return ci.slice(i, j < 0 ? undefined : i + 1 + j); };
  for (const nom of ["validate-api", "e2e-shard"]) assert.match(job(nom), /if: \$\{\{ !cancelled\(\) && (needs\.reprise\.outputs\.reprendre != 'oui' && )?needs\.nature-du-diff\.outputs\.documentation_seule != 'oui' && \(/, nom);
  for (const nom of ["validate", "e2e", "image"]) {
    const j = job(nom);
    assert.match(j, /nature-du-diff/, nom);
    assert.match(j, /git show "\$BASE_SHA:scripts\/ci\/documentation-seule\.mjs" > "\$RUNNER_TEMP\/regle-doc\.mjs"/, nom);
    assert.match(j, /--verifier/, nom);
  }
  // Le noyau est toujours exigé, et un job sauté n'est accepté que confirmé.
  // Une ligne « test » par condition (un échec au milieu d'une chaîne « && » n'arrête pas bash -e) ; exécuté plus bas.
  assert.doesNotMatch(job("validate"), /^\s+test [^\n]*&& test/m);
  assert.doesNotMatch(job("validate-noyau"), /nature-du-diff/);
});

// ── Exécution réelle des scripts de ci.yml (relecture du 25.12 : un « test … && test … » au milieu d'un script ne
// l'arrête pas sous bash -e ; lire le texte ne suffit pas, on exécute le script extrait tel quel).

/** Script `run: |` de l'étape `nom` du job `job` de ci.yml, tel que GitHub le passe à `bash -e`. */
function scriptDeLEtape(job, nom, occurrence = 0) {
  const lignes = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8").split("\n");
  const debutJob = lignes.indexOf(`  ${job}:`);
  assert.ok(debutJob >= 0, job);
  let vus = 0;
  for (let i = debutJob + 1; i < lignes.length && !/^  [a-z0-9-]+:$/.test(lignes[i]); i++) {
    if (lignes[i].trim() !== `- name: ${nom}` || vus++ !== occurrence) continue;
    for (let k = i + 1; k < lignes.length; k++) {
      if (lignes[k] === "        run: |") {
        const corps = [];
        for (let m = k + 1; m < lignes.length && (lignes[m].startsWith("          ") || lignes[m].trim() === ""); m++) corps.push(lignes[m].slice(10));
        return corps.join("\n");
      }
      if (/^      - /.test(lignes[k])) break;
    }
  }
  assert.fail(`étape introuvable : ${job} / ${nom}`);
}

/** Dépôt jetable : base (avec la règle de ce commit), puis une tête de PR qui touche `fichier`. origin = lui-même. */
function depotDePr(fichier) {
  const d = mkdtempSync(join(tmpdir(), "doc-seule-ci-"));
  const g = (...a) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" });
  g("init", "-q");
  mkdirSync(join(d, "scripts/ci"), { recursive: true });
  writeFileSync(join(d, "scripts/ci/documentation-seule.mjs"), readFileSync(new URL("./documentation-seule.mjs", import.meta.url)));
  writeFileSync(join(d, "README.md"), "base\n");
  g("add", "-A"); g("commit", "-qm", "base");
  const base = g("rev-parse", "HEAD").trim();
  mkdirSync(join(d, fichier, ".."), { recursive: true });
  writeFileSync(join(d, fichier), "modifié\n");
  g("add", "-A"); g("commit", "-qm", "pr");
  g("remote", "add", "origin", d);
  return { d, base };
}

function jouer(script, d, env) {
  const tmp = mkdtempSync(join(tmpdir(), "doc-seule-runner-"));
  const sortie = join(tmp, "sortie");
  writeFileSync(sortie, "");
  try {
    execFileSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
      cwd: d, stdio: "pipe", env: { PATH: process.env.PATH, HOME: process.env.HOME, RUNNER_TEMP: tmp, GITHUB_OUTPUT: sortie, GITHUB_STEP_SUMMARY: join(tmp, "resume"), ...env },
    });
    return { code: 0, sortie: readFileSync(sortie, "utf8") };
  } catch (e) {
    return { code: e.status ?? 1, sortie: readFileSync(sortie, "utf8") };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("F7R-003 : validate — le verdict exécuté n'est vert que noyau réussi ET (API réussie OU documentation seule confirmée vers main)", () => {
  const script = scriptDeLEtape("validate", "Noyau et toutes les tranches API ont réussi");
  const doc = depotDePr("analyses/a.md");
  const code = depotDePr("apps/web/src/a.ts");
  const pr = (depot, autre = {}) => ({ GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: depot.base, DOC: "oui", ...autre });
  try {
    const cas = [
      // [libellé, dépôt, variables, code attendu, mode attendu]
      ["tout vert (CI complète)", code, pr(code, { NOYAU: "success", API: "success", DOC: "non" }), 0, "complet"],
      ["tout vert sur push", code, { GITHUB_EVENT_NAME: "push", NOYAU: "success", API: "success" }, 0, "complet"],
      ["documentation seule confirmée", doc, pr(doc, { NOYAU: "success", API: "skipped" }), 0, "documentation"],
      ["noyau rouge", doc, pr(doc, { NOYAU: "failure", API: "skipped" }), 1],
      ["noyau annulé", doc, pr(doc, { NOYAU: "cancelled", API: "skipped" }), 1],
      ["noyau ignoré", doc, pr(doc, { NOYAU: "skipped", API: "skipped" }), 1],
      ["API rouge", doc, pr(doc, { NOYAU: "success", API: "failure" }), 1],
      ["API annulée", doc, pr(doc, { NOYAU: "success", API: "cancelled" }), 1],
      ["API rouge sur push", code, { GITHUB_EVENT_NAME: "push", NOYAU: "success", API: "failure" }, 1],
      ["API ignorée sur push", code, { GITHUB_EVENT_NAME: "push", NOYAU: "success", API: "skipped", DOC: "oui" }, 1],
      ["sortie « non » de nature-du-diff", doc, pr(doc, { NOYAU: "success", API: "skipped", DOC: "non" }), 1],
      ["sortie vide de nature-du-diff", doc, pr(doc, { NOYAU: "success", API: "skipped", DOC: "" }), 1],
      ["« oui » mensonger : la PR touche du code", code, pr(code, { NOYAU: "success", API: "skipped" }), 1],
      ["PR vers une autre base que main", doc, pr(doc, { NOYAU: "success", API: "skipped", GITHUB_BASE_REF: "feat/x" }), 1],
      ["base illisible", doc, pr(doc, { NOYAU: "success", API: "skipped", BASE_SHA: "0".repeat(40) }), 1],
    ];
    // Réunion avec #923 (reprise du résultat de la PR sur main) : tableau rejoué avec REPRISE et DOC ensemble.
    if (script.includes("REPRISE")) {
      const push = (autre) => ({ GITHUB_EVENT_NAME: "push", BASE_SHA: "", ...autre });
      cas.push(
        ["reprise sur main : noyau et API sautés", code, push({ REPRISE: "oui", NOYAU: "skipped", API: "skipped" }), 0, "repris"],
        ["reprise et DOC « oui » : la reprise décide seule", code, push({ REPRISE: "oui", NOYAU: "skipped", API: "skipped", DOC: "oui" }), 0, "repris"],
        ["reprise annoncée mais noyau rouge", code, push({ REPRISE: "oui", NOYAU: "failure", API: "skipped" }), 1],
        ["reprise annoncée mais API rouge", code, push({ REPRISE: "oui", NOYAU: "skipped", API: "failure" }), 1],
        ["reprise annoncée, noyau joué, API sautée", code, push({ REPRISE: "oui", NOYAU: "success", API: "skipped" }), 1],
        ["reprise « non » et DOC « oui » sur push", code, push({ REPRISE: "non", NOYAU: "success", API: "skipped", DOC: "oui" }), 1],
        ["PR doc, reprise vide, tout vert", doc, pr(doc, { REPRISE: "", NOYAU: "success", API: "success" }), 0, "complet"],
        ["PR doc, reprise « oui » mensongère, noyau rouge", doc, pr(doc, { REPRISE: "oui", NOYAU: "failure", API: "skipped" }), 1],
      );
    }
    for (const [libelle, depot, env, attendu, mode] of cas) {
      const r = jouer(script, depot.d, env);
      assert.equal(r.code === 0 ? 0 : 1, attendu, libelle);
      if (mode) assert.match(r.sortie, new RegExp(`^mode=${mode}$`, "m"), libelle);
    }
  } finally {
    rmSync(doc.d, { recursive: true, force: true });
    rmSync(code.d, { recursive: true, force: true });
  }
});

test("F7R-003 : e2e et image — la confirmation exécutée refuse une PR de code, une autre base et une base illisible", () => {
  const scripts = [scriptDeLEtape("e2e", "Documentation seule confirmée (F7R-003)"), scriptDeLEtape("image", "Documentation seule confirmée (F7R-003)")];
  const doc = depotDePr("docs/audits/a.md");
  const code = depotDePr(".github/workflows/ci.yml");
  try {
    for (const script of scripts) {
      assert.equal(jouer(script, doc.d, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: doc.base }).code, 0);
      assert.notEqual(jouer(script, code.d, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: code.base }).code, 0);
      assert.notEqual(jouer(script, doc.d, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "feat/x", BASE_SHA: doc.base }).code, 0);
      assert.notEqual(jouer(script, doc.d, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: "0".repeat(40) }).code, 0);
    }
    const tranches = scriptDeLEtape("e2e", "Toutes les tranches e2e ont réussi");
    for (const r of ["failure", "cancelled", "skipped", ""]) assert.notEqual(jouer(tranches, doc.d, { RESULT: r }).code, 0, r);
    assert.equal(jouer(tranches, doc.d, { RESULT: "success" }).code, 0);
    if (tranches.includes("REPRISE")) {
      assert.equal(jouer(tranches, doc.d, { REPRISE: "oui", RESULT: "skipped" }).code, 0);
      for (const r of ["failure", "cancelled", ""]) assert.notEqual(jouer(tranches, doc.d, { REPRISE: "oui", RESULT: r }).code, 0, `reprise ${r}`);
      assert.notEqual(jouer(tranches, doc.d, { REPRISE: "non", RESULT: "skipped" }).code, 0);
    }
  } finally {
    rmSync(doc.d, { recursive: true, force: true });
    rmSync(code.d, { recursive: true, force: true });
  }
});

test("F7R-003 : nature-du-diff exécuté — « oui » seulement pour une PR de documentation vers main ; tout échec donne « non », jamais un rouge", () => {
  const script = scriptDeLEtape("nature-du-diff", "Lire le diff avec la règle de la base");
  const doc = depotDePr("analyses/b.md");
  const code = depotDePr("scripts/ci/documentation-seule.mjs");
  try {
    const sortie = (depot, env) => { const r = jouer(script, depot.d, env); assert.equal(r.code, 0); return r.sortie.trim(); };
    assert.equal(sortie(doc, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: doc.base }), "documentation_seule=oui");
    assert.equal(sortie(code, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: code.base }), "documentation_seule=non");
    assert.equal(sortie(doc, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "feat/x", BASE_SHA: doc.base }), "documentation_seule=non");
    assert.equal(sortie(doc, { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main", BASE_SHA: "0".repeat(40) }), "documentation_seule=non");
    assert.equal(sortie(doc, { GITHUB_EVENT_NAME: "push", BASE_SHA: "" }), "documentation_seule=non");
  } finally {
    rmSync(doc.d, { recursive: true, force: true });
    rmSync(code.d, { recursive: true, force: true });
  }
});
