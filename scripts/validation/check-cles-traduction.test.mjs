import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("refuse une même clé JSON écrite de deux façons et nomme la clé", (t) => {
  const dossier = mkdtempSync(join(tmpdir(), "fadi-cles-"));
  t.after(() => rmSync(dossier, { recursive: true }));
  const catalogue = join(dossier, "en.json");
  writeFileSync(catalogue, String.raw`{
  "Surface": "Area",
  "\u0053urface": "Surface"
}`);
  const script = fileURLToPath(new URL("./check-cles-traduction.mjs", import.meta.url));
  const resultat = spawnSync(process.execPath, [script, catalogue], { encoding: "utf8" });
  assert.equal(resultat.status, 1);
  assert.match(resultat.stderr, /en\.json:3 — Clé de traduction en double "Surface"/u);
});
