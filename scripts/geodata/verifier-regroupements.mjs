import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const dossier = new URL("../../docs/geodata/sources/registre/", import.meta.url);
const lire = (nom) => readFileSync(new URL(nom, dossier));
const json = (nom) => JSON.parse(lire(nom).toString("utf8"));

const registreBrut = lire("registre-universel-v2.json");
const registre = JSON.parse(registreBrut.toString("utf8"));
const natures = json("natures.json");
const metier = json("matrice-metier.json");
const logiques = json("referentiels-logiques.json");

function ensembleUnique(elements, message) {
  const uniques = new Set(elements);
  assert.equal(uniques.size, elements.length, message);
  return uniques;
}

function nombres(elements) {
  const compteurs = new Map();
  for (const element of elements) {
    compteurs.set(element, (compteurs.get(element) ?? 0) + 1);
  }
  return Object.fromEntries(compteurs);
}

const sources = ensembleUnique(registre.sources.map((source) => source.id), "identifiants du registre");
const sousFamilles = ensembleUnique(registre.taxonomie.sous_familles.map((ligne) => ligne.code), "taxonomie native");
const codesNature = ensembleUnique(natures.definitions.map((ligne) => ligne.code), "codes de nature");
assert.equal(natures.schema, "fadi/registre-natures/1");
assert.deepEqual(ensembleUnique(natures.references.map((ligne) => ligne.source_id), "une ligne par référence"), sources);
for (const ligne of natures.references) {
  assert.ok(ligne.origine.trim(), `origine de ${ligne.source_id}`);
  assert.ok(codesNature.has(ligne.nature) || ligne.nature === "inconnue", `nature de ${ligne.source_id}`);
  const supplementaires = ligne.natures_supplementaires ?? [];
  ensembleUnique([ligne.nature, ...supplementaires], `natures multiples de ${ligne.source_id}`);
  if (supplementaires.length > 0) {
    assert.ok(ligne.natures_supplementaires_origine?.trim(), `origine des natures supplémentaires de ${ligne.source_id}`);
    assert.ok(supplementaires.every((code) => codesNature.has(code)), `nature supplémentaire inconnue pour ${ligne.source_id}`);
  }
}
assert.deepEqual(nombres(natures.references.map((ligne) => ligne.nature)), natures.comptes_controles);
assert.deepEqual(nombres(natures.references.flatMap((ligne) => [ligne.nature, ...(ligne.natures_supplementaires ?? [])])),
  natures.comptes_toutes_natures);

const blobRegistre = createHash("sha1").update(`blob ${registreBrut.length}\0`).update(registreBrut).digest("hex");
assert.equal(metier.blob_registre, blobRegistre, "version du registre citée par la matrice");
assert.equal(metier.statut, "validee");
assert.equal(metier.validation.blob_proposition, "97e170dc2eacead7b70de075c13dbb47471d9a1b");
assert.equal(metier.domaines.length, 15);
const domaines = ensembleUnique(metier.domaines.map((ligne) => ligne.id), "domaines métier");
assert.deepEqual(ensembleUnique(metier.rattachements.map((ligne) => ligne.code), "une ligne métier par sous-famille"), sousFamilles);
for (const ligne of metier.rattachements) {
  assert.ok(["héritage famille", "exception explicite"].includes(ligne.regle), `règle de ${ligne.code}`);
  const cibles = ensembleUnique(ligne.domaines_metier, `domaines métier de ${ligne.code}`);
  assert.ok(cibles.size > 0 && [...cibles].every((domaine) => domaines.has(domaine)), `lien métier inconnu pour ${ligne.code}`);
}

ensembleUnique(logiques.referentiels.map((ligne) => ligne.nom), "noms des référentiels");
for (const ligne of logiques.referentiels) {
  const familles = ensembleUnique(ligne.sous_familles, `sous-familles de ${ligne.nom}`);
  assert.ok(familles.size > 0 && [...familles].every((code) => sousFamilles.has(code)), `sous-famille inconnue pour ${ligne.nom}`);
  ensembleUnique(ligne.pistes.map((piste) => piste.source_id), `pistes de ${ligne.nom}`);
  for (const [index, piste] of ligne.pistes.entries()) {
    assert.equal(piste.rang, index + 1, `rang de ${piste.source_id} dans ${ligne.nom}`);
    assert.ok(sources.has(piste.source_id), `piste inconnue dans ${ligne.nom}`);
  }
}

const liensParSousFamille = new Map();
for (const source of registre.sources) {
  for (const code of new Set(source.taxonomie)) {
    const ids = liensParSousFamille.get(code) ?? [];
    ids.push(source.id);
    liensParSousFamille.set(code, ids);
  }
}
const paires = new Set();
for (const ids of liensParSousFamille.values()) {
  ids.sort();
  for (let a = 0; a < ids.length; a++) {
    for (let b = a + 1; b < ids.length; b++) {
      paires.add(JSON.stringify([ids[a], ids[b]]));
    }
  }
}
const rattachements = metier.rattachements.reduce((total, ligne) => total + ligne.domaines_metier.length, 0);
console.log(`Regroupements : ${sources.size} références, ${sousFamilles.size} sous-familles, ${rattachements} liens métier, ${logiques.referentiels.length} référentiels, ${paires.size} paires de recouvrement.`);
