// Garde de la cartographie A15.0 (agent spatial IA, extension 12) : docs/workstreams/moteur-3d/A15-CARTOGRAPHIE.tsv.
// Refuse : un outil MCP déclaré dans le code (Planche ou Studio) sans ligne, ou une ligne sans outil ; un niveau hors
// de la liste fermée ; une consultation dont l'outil n'est pas en lecture seule dans le code, ou une proposition qui
// l'est ; une proposition sans accord humain ; un chemin de preuve introuvable ; un intitulé de test absent du fichier
// de preuve. Lecture du code source en texte : aucun module TypeScript n'est chargé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const lire = (chemin) => readFileSync(join(racine, chemin), "utf8");
const CARTE = "docs/workstreams/moteur-3d/A15-CARTOGRAPHIE.tsv";
const PLANCHE = "packages/sandbox-planche-model/src/agents-mcp.ts";
const STUDIO = "packages/atelier-model/src/studio/agents/mcp.ts";
const NIVEAUX = new Set(["consultation", "consultation-sur-accord", "proposition", "simulation", "validation", "ecriture"]);
const COLONNES = ["serveur", "outil", "niveau", "accord_humain", "trace", "apercu", "refus", "code", "preuve_fichier", "preuve_test", "constat"];

const [entete, ...corps] = lire(CARTE).trimEnd().split("\n");
const lignes = corps.map((l) => Object.fromEntries(l.split("\t").map((v, i) => [COLONNES[i], v])));

/** Outils de la Planche : le type union `NomOutilMcpPlanche`. */
function outilsPlanche() {
  const m = lire(PLANCHE).match(/export type NomOutilMcpPlanche =([^;]+);/);
  assert.ok(m, "type NomOutilMcpPlanche introuvable");
  return [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
}
/** Outils de Studio : les `name` du tableau `STUDIO_OUTILS_MCP`. */
function outilsStudio() {
  const s = lire(STUDIO);
  const debut = s.indexOf("export const STUDIO_OUTILS_MCP");
  assert.ok(debut >= 0, "STUDIO_OUTILS_MCP introuvable");
  return [...s.slice(debut, s.indexOf("] as StudioOutilMcp[]", debut)).matchAll(/name: "([a-z_]+)"/g)].map((x) => x[1]);
}
/** Lecture seule dans le code : premières annotations qui suivent le nom de l'outil dans le tableau des outils. */
function lectureSeule(fichier, tableau, outil) {
  const s = lire(fichier);
  const debut = s.indexOf(tableau);
  const i = s.indexOf(`"${outil}"`, debut);
  assert.ok(debut >= 0 && i > 0, `${outil} introuvable dans ${fichier}`);
  const a = s.indexOf("annotations", i);
  const bloc = s.slice(a, s.indexOf("}", a) + 1).replace(/\s+/g, "");
  return !bloc.includes("readOnlyHint:false");
}

test("en-tête fermé", () => assert.deepEqual(entete.split("\t"), COLONNES));

test("une ligne par outil déclaré, ni plus ni moins", () => {
  const attendu = [...outilsPlanche().map((o) => `planche:${o}`), ...outilsStudio().map((o) => `studio:${o}`)].sort();
  assert.deepEqual(lignes.map((l) => `${l.serveur}:${l.outil}`).sort(), attendu);
});

test("niveaux fermés, lecture seule cohérente avec le code, accord humain des propositions", () => {
  for (const l of lignes) {
    assert.ok(NIVEAUX.has(l.niveau), `${l.outil} : niveau ${l.niveau}`);
    assert.ok(["oui", "non"].includes(l.accord_humain), `${l.outil} : accord ${l.accord_humain}`);
    const lecture = l.serveur === "planche"
      ? lectureSeule(PLANCHE, "export const OUTILS_MCP_PLANCHE", l.outil)
      : lectureSeule(STUDIO, "export const STUDIO_OUTILS_MCP", l.outil);
    if (l.niveau.startsWith("consultation")) assert.ok(lecture, `${l.outil} : consultation non marquée en lecture seule`);
    if (l.niveau === "proposition") {
      assert.ok(!lecture, `${l.outil} : proposition marquée en lecture seule`);
      assert.equal(l.accord_humain, "oui", `${l.outil} : proposition sans accord humain`);
    }
    for (const c of COLONNES) assert.ok(l[c] && l[c].trim(), `${l.outil} : colonne ${c} vide`);
  }
});

test("preuves : fichiers existants et intitulés de tests présents", () => {
  for (const l of lignes) {
    assert.ok(existsSync(join(racine, l.code)), `${l.outil} : ${l.code} introuvable`);
    assert.ok(existsSync(join(racine, l.preuve_fichier)), `${l.outil} : ${l.preuve_fichier} introuvable`);
    assert.ok(lire(l.preuve_fichier).includes(l.preuve_test), `${l.outil} : intitulé absent de ${l.preuve_fichier}`);
  }
});
