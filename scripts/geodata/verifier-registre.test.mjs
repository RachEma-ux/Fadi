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

test("une référence sans page de licence ni motif est refusée", () => {
  const r = charger();
  delete r.sources.find((s) => s.revue_e58?.licence === "non_lue").revue_e58;
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("ni page de licence, ni motif")));
});

test("une licence non lue ne peut pas ouvrir un droit", () => {
  const r = charger();
  r.sources.find((s) => s.revue_e58?.licence === "non_lue").droits.stockage = "autorise";
  assert.ok(verifierRegistre(r).ecarts.some((m) => m.includes("droit qualifié sans licence lue")));
});

test("un millésime sans citation, ou donné sans être affiché, est refusé", () => {
  const r = charger();
  delete r.sources.find((s) => s.millesime.etat === "affiche").millesime.citation;
  r.sources.find((s) => s.millesime.etat === "non_evalue").millesime.valeur = "2024";
  assert.equal(verifierRegistre(r).ecarts.filter((m) => m.includes("millésime")).length, 2);
});
