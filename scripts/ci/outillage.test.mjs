/**
 * Outillage de la CI (lot 2 du 25.12.2026) : dépendances Python figées avec empreintes (X-068).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const racine = new URL("../../", import.meta.url);
const lire = (chemin) => readFileSync(new URL(chemin, racine), "utf8");
const workflows = () => readdirSync(new URL(".github/workflows/", racine)).filter((f) => /\.ya?ml$/.test(f))
  .map((f) => [f, lire(`.github/workflows/${f}`)]);

test("X-068 : chaque pip install de la CI lit un fichier figé, empreintes exigées, roues seules", () => {
  for (const [f, texte] of workflows()) {
    for (const ligne of texte.split("\n").filter((l) => /\bpip3? install\b/.test(l) && !/^\s*#/.test(l))) {
      assert.match(ligne, /--require-hashes -r [\w./-]+requirements\.txt/, `${f} : ${ligne.trim()}`);
      assert.match(ligne, /--only-binary=:all:/, `${f} : ${ligne.trim()}`);
    }
  }
  const req = lire("apps/api/test-corpus/ifc/requirements.txt").split("\n").filter((l) => l && !l.startsWith("#"));
  assert.ok(req.length > 0);
  for (const l of req) assert.match(l, /^[a-z0-9][a-z0-9.-]*==[\w.]+ --hash=sha256:[0-9a-f]{64}$/, l);
  const noms = req.map((l) => l.split("==")[0]);
  for (const exige of ["ifcopenshell", "pytest"]) assert.ok(noms.includes(exige), `${exige} absent`);
  assert.equal(new Set(noms).size, noms.length, "paquet en double");
});

test("G1-020 : chaque job lourd relève sa mémoire, au départ puis en dernière étape, sans jamais rougir", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const ci = lire(".github/workflows/ci.yml").split("\n");
  for (const nom of ["validate-noyau", "validate-api", "e2e-shard", "image", "studio-v1-validation"]) {
    const debut = ci.indexOf(`  ${nom}:`);
    assert.ok(debut >= 0, nom);
    const fin = ci.findIndex((l, i) => i > debut && /^ {2}[A-Za-z0-9_-]+:$/.test(l));
    const etapes = ci.slice(debut, fin < 0 ? undefined : fin).filter((l) => /^ {6}- (name|uses|run):/.test(l));
    assert.match(etapes[0], /actions\/checkout@v4/, `${nom} : le checkout d'abord`);
    assert.equal(etapes[1], "      - name: Mémoire du runner au départ", `${nom} : relevé au départ`);
    assert.equal(etapes.at(-1), "      - name: Mémoire du job (pic et minimum disponible)", `${nom} : relevé en dernier`);
  }
  assert.equal(ci.filter((l) => l === "        run: bash scripts/ci/memoire.sh fin || true").length, 5);
  // Le script ne rougit jamais, même appelé sans départ ni dossier.
  const tmp = mkdtempSync(join(tmpdir(), "memoire-"));
  const env = { ...process.env, RUNNER_TEMP: tmp, GITHUB_STEP_SUMMARY: join(tmp, "resume.md") };
  const script = new URL("./memoire.sh", import.meta.url).pathname;
  assert.match(execFileSync("bash", [script, "fin"], { env, encoding: "utf8" }), /Mémoire du job/);
  execFileSync("bash", [script, "debut"], { env, encoding: "utf8" });
  assert.match(execFileSync("bash", [script, "fin"], { env, encoding: "utf8" }), /pic utilisé \d+ Mio, minimum disponible \d+ Mio/);
});

test("AIT-048 : inventaire des composants tiers et de leurs licences, produit en CI", async () => {
  const { inventaire, tableau } = await import("./inventaire-licences.mjs");
  const sbom = { components: [
    { name: "web", version: "0.1.0", purl: "pkg:npm/%40fadi/web@0.1.0" },
    { name: "b", version: "1.0.0", purl: "pkg:npm/b@1.0.0", licenses: [{ license: { id: "MIT" } }] },
    { name: "a", group: "@x", version: "2.0.0", purl: "pkg:npm/%40x/a@2.0.0", licenses: [{ expression: "MIT OR Apache-2.0" }] },
    { name: "c", version: "3.0.0", purl: "pkg:npm/c@3.0.0" },
  ] };
  const composants = inventaire(sbom);
  assert.deepEqual(composants.map((c) => [c.nom, c.licences.join(";")]), [["@x/a", "MIT OR Apache-2.0"], ["b", "MIT"], ["c", ""]]);
  const md = tableau(composants);
  assert.match(md, /\| c \| 3\.0\.0 \| \(non déclarée\) \|/);
  assert.match(md, /\| MIT \| 1 \|/);
  const ci = lire(".github/workflows/ci.yml");
  assert.match(ci, /run: node scripts\/ci\/inventaire-licences\.mjs "\$RUNNER_TEMP\/inventaire-licences" "\$GITHUB_STEP_SUMMARY"/);
  assert.match(ci, /name: inventaire-licences\n\s+path: \$\{\{ runner\.temp \}\}\/inventaire-licences\//);
});
