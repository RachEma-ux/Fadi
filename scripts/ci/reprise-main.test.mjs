import { test } from "node:test";
import assert from "node:assert/strict";
import { decider, controlerJobs, shaTesteDuJournal, db3Actif, DEPOT, FICHIER_CI, REQUIS } from "./reprise-main.mjs";


const h = (c) => c.repeat(40);
const MAIN = h("a"), ARBRE = h("b"), BASE = h("c"), TETE = h("d"), TESTE = h("e");
const maintenant = Date.parse("2026-12-22T20:00:00Z");

const etapes = { "Studio V1 — API, navigateur et réouverture sur PostGIS neuf": [{ name: "Recette non exécutée (PR hors périmètre Studio)", conclusion: "skipped" }, { name: "Profil neuf, recette réelle et redémarrage borné", conclusion: "success" }], validate: [{ name: "Tests API réunis — chaque fichier", conclusion: "success" }] };
const jobsVerts = () => [
  ...REQUIS.map((name) => ({ name, conclusion: "success", steps: etapes[name] ?? [] })),
  { name: "validate-api (p7)", conclusion: "success" },
  { name: "validate-api (reste)", conclusion: "success" },
  { name: "e2e (planche)", conclusion: "success" },
  { name: "aiguillage / choisir", conclusion: "success" },
  { name: "Mission 004 — documentation sans base (intégration non exécutée)", conclusion: "skipped" },
];
const passage = (p = {}) => ({ id: 1, event: "pull_request", path: FICHIER_CI, repository: { full_name: DEPOT }, head_repository: { full_name: DEPOT }, status: "completed", conclusion: "success", head_sha: TETE, updated_at: "2026-12-22T19:30:00Z", html_url: "https://github.com/x/1", ...p });

function cas(m = {}) {
  return {
    activee: true, evenement: "push", ref: "refs/heads/main",
    commitMain: { sha: MAIN, arbre: ARBRE, parents: [BASE, TETE] },
    passages: [passage()],
    jobsDe: async () => jobsVerts(),
    journauxApiDe: async () => [`DB3_COMMIT_SHA="${TESTE}" \\`, `x DB3_COMMIT_SHA="${TESTE}"`],
    journalValidateDe: async () => "✓ DB-3 actif : toutes les suites API tournent sur la base attestée",
    commitTeste: async () => ({ arbre: ARBRE, parents: [BASE, TETE] }),
    maintenant,
    ...m,
  };
}

test("tout prouvé : reprise, avec le passage cité", async () => {
  const d = await decider(cas());
  assert.equal(d.reprendre, true);
  assert.equal(d.teste, TESTE);
  assert.match(d.motif, /identique/);
});

test("refus : variable absente, autre événement, autre branche, commit à un parent", async () => {
  assert.equal((await decider(cas({ activee: false }))).reprendre, false);
  assert.equal((await decider(cas({ evenement: "pull_request" }))).reprendre, false);
  assert.equal((await decider(cas({ ref: "refs/heads/autre" }))).reprendre, false);
  assert.equal((await decider(cas({ commitMain: { sha: MAIN, arbre: ARBRE, parents: [BASE] } }))).reprendre, false);
});

test("refus : arbre différent (main a bougé entre la CI de la PR et la fusion)", async () => {
  const d = await decider(cas({ commitTeste: async () => ({ arbre: h("f"), parents: [BASE, TETE] }) }));
  assert.equal(d.reprendre, false);
  assert.match(d.motif, /arbre testé/);
});

test("refus : PR d'un fork, autre workflow, autre dépôt", async () => {
  for (const p of [{ head_repository: { full_name: "inconnu/Fadi" } }, { path: ".github/workflows/autre.yml" }, { repository: { full_name: "x/y" } }]) {
    const d = await decider(cas({ passages: [passage(p)] }));
    assert.equal(d.reprendre, false, JSON.stringify(p));
  }
});

test("refus : passage rouge, annulé, en cours, sur une autre tête, de plus de 24 h", async () => {
  for (const p of [{ conclusion: "failure" }, { conclusion: "cancelled" }, { status: "in_progress", conclusion: null }, { head_sha: h("7") }, { updated_at: "2026-12-21T19:00:00Z" }]) {
    assert.equal((await decider(cas({ passages: [passage(p)] }))).reprendre, false, JSON.stringify(p));
  }
});

test("refus : un job rouge, un job sauté hors de la liste connue, un job requis absent", async () => {
  const rouge = jobsVerts().map((j) => (j.name === "e2e (planche)" ? { ...j, conclusion: "failure" } : j));
  assert.equal((await decider(cas({ jobsDe: async () => rouge }))).reprendre, false);
  const saute = [...jobsVerts(), { name: "image", conclusion: "skipped" }].filter((j, i, t) => !(j.name === "image" && j.conclusion === "success"));
  assert.equal((await decider(cas({ jobsDe: async () => saute }))).reprendre, false);
  assert.ok(controlerJobs(jobsVerts().filter((j) => j.name !== "validate")).some((r) => r.includes("validate")));
  assert.ok(controlerJobs(jobsVerts().filter((j) => !j.name.startsWith("e2e ("))).length > 0);
});

test("refus : DB-3 non jouée", async () => {
  const d = await decider(cas({ journalValidateDe: async () => "DB-3 non exécuté : secret absent" }));
  assert.equal(d.reprendre, false);
  assert.match(d.motif, /DB-3/);
  assert.equal(db3Actif("✓ DB-3 actif"), true);
});

test("refus : commit testé absent ou différent selon les tranches ; commit testé qui ne fusionne pas la tête", async () => {
  assert.equal((await decider(cas({ journauxApiDe: async () => ["rien"] }))).reprendre, false);
  assert.equal((await decider(cas({ journauxApiDe: async () => [`DB3_COMMIT_SHA="${TESTE}"`, `DB3_COMMIT_SHA="${h("1")}"`] }))).reprendre, false);
  assert.equal((await decider(cas({ commitTeste: async () => ({ arbre: ARBRE, parents: [BASE, h("2")] }) }))).reprendre, false);
  assert.equal(shaTesteDuJournal(`DB3_COMMIT_SHA="${TESTE}"`), TESTE);
});

test("API en panne : la lecture lève, la décision le laisse remonter (le principal joue alors tout)", async () => {
  await assert.rejects(decider(cas({ jobsDe: async () => { throw new Error("API 502"); } })));
});

test("refus : Studio V1 vert sans recette jouée (PR hors périmètre), tests API réunis sautés", async () => {
  const horsPerimetre = jobsVerts().map((j) => (j.name.startsWith("Studio V1") ? { ...j, steps: [{ name: "Recette non exécutée (PR hors périmètre Studio)", conclusion: "success" }, { name: "Profil neuf, recette réelle et redémarrage borné", conclusion: "skipped" }] } : j));
  const d = await decider(cas({ jobsDe: async () => horsPerimetre }));
  assert.equal(d.reprendre, false);
  assert.match(d.motif, /non jouée/);
  const sansApi = jobsVerts().map((j) => (j.name === "validate" ? { ...j, steps: [] } : j));
  assert.equal((await decider(cas({ jobsDe: async () => sansApi }))).reprendre, false);
});

test("refus : commit testé sur une autre base que main (premier parent différent), même avec un arbre égal", async () => {
  const d = await decider(cas({ commitTeste: async () => ({ arbre: ARBRE, parents: [h("3"), TETE] }) }));
  assert.equal(d.reprendre, false);
  assert.match(d.motif, /autre base/);
});
