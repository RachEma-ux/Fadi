import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifierRegistre } from "./verifier-registre.mjs";

const chemin = new URL("../../docs/geodata/sources/registre/registre-universel-v2.json", import.meta.url);
const charger = () => JSON.parse(readFileSync(chemin, "utf8"));

test("le registre livré est conforme", () => {
  assert.deepEqual(verifierRegistre(charger()).ecarts, []);
});

test("une autorisation d'exploitation est refusée", () => {
  const r = charger();
  r.sources[0].autorisation_exploitation = true;
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("autorisation_exploitation")));
});

test("une valeur de droit hors liste est refusée", () => {
  const r = charger();
  r.sources[0].droits.commercial = "peut-etre";
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("droits.commercial")));
});

test("un usage manquant est refusé", () => {
  const r = charger();
  delete r.sources[0].droits.export;
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("couvrir exactement")));
});

test("un lien sans réciproque est refusé", () => {
  const r = charger();
  r.taxonomie.sous_familles[0].pistes_ordonnees.push("ID-INEXISTANT");
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("lien inverse absent")));
});

test("un comptage faux est refusé", () => {
  const r = charger();
  r.comptages.niveaux_preuve.C += 1;
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("niveaux_preuve.C")));
});

test("un statut incohérent avec le niveau de preuve est refusé", () => {
  const r = charger();
  const c = r.sources.find((s) => s.niveau_preuve === "D");
  c.statut = "candidate";
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("incohérent")));
});
