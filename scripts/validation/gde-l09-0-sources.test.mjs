// Garde de GDE-L09.0 : table des sources des 36 familles de diagrammes (catalogue thématique, GDE-07).
// Elle reste alignée sur l'inventaire de Dot (QUALIFICATION-36-GABARITS.md) et sur le code : un état pris dans
// une liste fermée, un producteur cité seulement s'il existe avec son test, rien n'est compté comme livré.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DOSSIER = resolve(RACINE, "docs/workstreams/moteur-3d");
const TABLE = resolve(DOSSIER, "GDE-L09-0-SOURCES.tsv");
const ENTETE = ["domaine", "famille", "dot", "etat", "producteur", "preuve_fichier", "preuve_test", "raccord", "condition_activation"];
const ETATS = new Set(["producteur-raccorde", "producteur-non-raccorde", "blocage-qualifie", "import-generique", "indisponible"]);
const AVEC_PRODUCTEUR = new Set(["producteur-raccorde", "producteur-non-raccorde", "blocage-qualifie"]);

const [entete, ...lignes] = readFileSync(TABLE, "utf8").trimEnd().split("\n").map((l) => l.split("\t"));
const rangs = lignes.map((c) => Object.fromEntries(ENTETE.map((k, i) => [k, c[i]])));

/** Inventaire de Dot : domaine, famille et code N / I / M, dans l'ordre. */
function inventaire() {
  const texte = readFileSync(resolve(DOSSIER, "QUALIFICATION-36-GABARITS.md"), "utf8");
  return texte.split("\n").filter((l) => /^\| (Territoire|Mobilité|Environnement|Économie|Projet) \|/.test(l)).map((l) => {
    const [, domaine, famille, entree] = l.split("|").map((c) => c.trim());
    return { domaine, famille, dot: entree.split(" :")[0].trim() };
  });
}

test("en-tête fixe, neuf colonnes par ligne, aucune cellule vide", () => {
  assert.deepEqual(entete, ENTETE);
  for (const c of lignes) {
    assert.equal(c.length, ENTETE.length, `colonnes : ${c[1]}`);
    assert.ok(c.every((v) => v.trim() !== ""), `cellule vide : ${c[1]}`);
  }
});

test("les 36 familles de l'inventaire de Dot, mêmes domaines, même ordre et même code N / I / M", () => {
  const dot = inventaire();
  assert.equal(dot.length, 36);
  assert.deepEqual(rangs.map(({ domaine, famille, dot: code }) => ({ domaine, famille, dot: code })), dot);
});

test("état pris dans la liste fermée, rien n'est compté comme livré", () => {
  for (const r of rangs) {
    assert.ok(ETATS.has(r.etat), `${r.famille} : état « ${r.etat} » hors liste`);
    assert.doesNotMatch(r.condition_activation, /\blivrée?s?\b/i, `${r.famille} : « livré » interdit dans la condition`);
  }
});

test("un producteur cité existe et son test porte l'intitulé cité ; sinon « aucun »", () => {
  for (const r of rangs) {
    if (AVEC_PRODUCTEUR.has(r.etat)) {
      assert.ok(existsSync(resolve(RACINE, r.producteur)), `${r.famille} : producteur introuvable ${r.producteur}`);
      assert.ok(existsSync(resolve(RACINE, r.preuve_fichier)), `${r.famille} : preuve introuvable ${r.preuve_fichier}`);
      const tests = readFileSync(resolve(RACINE, r.preuve_fichier), "utf8");
      const titres = [...tests.matchAll(/\b(?:it|test)\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
      assert.ok(titres.some((t) => t.includes(r.preuve_test)), `${r.famille} : aucun test « ${r.preuve_test} » dans ${r.preuve_fichier}`);
    } else {
      assert.equal(r.producteur, "aucun", `${r.famille} : un état ${r.etat} ne cite pas de producteur`);
      assert.equal(r.preuve_fichier, "—");
      assert.equal(r.preuve_test, "—");
    }
  }
});

test("raccord : un fichier existant pour un producteur raccordé, « aucun » pour tous les autres états", () => {
  for (const r of rangs) {
    if (r.etat === "producteur-raccorde") assert.ok(existsSync(resolve(RACINE, r.raccord)), `${r.famille} : raccord introuvable ${r.raccord}`);
    else assert.equal(r.raccord, "aucun", `${r.famille} : un état ${r.etat} n'a pas de raccord`);
  }
});
