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
