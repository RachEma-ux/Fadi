import test from "node:test";
import assert from "node:assert/strict";
import { avertissement } from "./echeances-revue.mjs";

test("revue des prix : silence à 22 jours, avertissement à 21 jours, à la veille et après l'échéance", () => {
  assert.equal(avertissement("2027-01-31", "2027-01-09"), null);
  assert.match(avertissement("2027-01-31", "2027-01-10"), /avant le 31\.01\.2027 \(21 jours\)/);
  assert.match(avertissement("2027-01-31", "2027-01-30"), /\(1 jour\)/);
  assert.match(avertissement("2027-01-31", "2027-01-31"), /échue/);
  assert.match(avertissement("2027-01-31", "2027-02-15"), /échue/);
  assert.match(avertissement(undefined, "2027-01-01"), /illisible/);
});
