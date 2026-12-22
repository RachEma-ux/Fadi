// Garde du cahier d'essais SRC-6b (Design Source V4.2, §10).
// Le cahier reste vérifiable sans base ni banc : quatre scénarios, préconditions, attendu et preuves,
// verdict pris dans une liste fermée, « non joué » tant qu'aucune preuve datée n'est jointe,
// liens relatifs existants, motifs et mappage HCP alignés sur le code livré.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CAHIER = resolve(RACINE, "docs/workstreams/geodata/source-v4/ESSAIS.md");
const texte = readFileSync(CAHIER, "utf8");
const SCENARIOS = ["10.1", "10.2", "10.3", "10.4"];
const VERDICTS = new Set(["Non joué", "Joué conforme", "Joué avec écart"]);

function section(id) {
  const debut = texte.indexOf(`\n## ${id} · `);
  assert.ok(debut >= 0, `section ${id} absente`);
  const fin = texte.indexOf("\n## ", debut + 1);
  return texte.slice(debut, fin < 0 ? undefined : fin);
}

test("quatre scénarios, chacun avec préconditions, attendu, preuves et constat", () => {
  const titres = [...texte.matchAll(/^## (10\.\d) · /gm)].map((m) => m[1]);
  assert.deepEqual(titres, SCENARIOS);
  for (const id of SCENARIOS) {
    const s = section(id);
    for (const rubrique of ["Préconditions.", "Attendu sur la base courante.", "Preuves à joindre.", "Constat."]) {
      assert.ok(s.includes(`\n${rubrique} `), `${id} : rubrique « ${rubrique} » absente`);
    }
  }
});

test("verdicts du récapitulatif pris dans la liste fermée, non joué sans preuve datée", () => {
  const lignes = texte.split("\n").filter((l) => /^\| 10\.\d /.test(l));
  assert.deepEqual(lignes.map((l) => l.slice(2, 6)), SCENARIOS);
  for (const ligne of lignes) {
    const [, scenario, verdict] = ligne.split("|").map((c) => c.trim());
    assert.ok(VERDICTS.has(verdict), `${scenario} : verdict « ${verdict} » hors liste`);
    const id = scenario.slice(0, 4);
    const constat = section(id).split("\nConstat. ")[1] ?? "";
    assert.ok(constat.startsWith(`${verdict}.`), `${id} : le constat ne reprend pas le verdict « ${verdict} »`);
    if (verdict === "Non joué") {
      assert.match(constat, /^Non joué\./, `${id} : le constat doit rester « Non joué » comme le récapitulatif`);
    } else {
      // Un essai joué porte sa date et un lien vers sa preuve.
      assert.match(constat, /\b20\d\d-\d\d-\d\d\b|\b\d{1,2} \p{L}+ 20\d\d\b/u, `${id} : essai joué sans date`);
      assert.match(constat, /\]\([^)]+\)/, `${id} : essai joué sans lien de preuve`);
    }
  }
});

test("chaque lien relatif du cahier désigne un fichier du dépôt", () => {
  const liens = [...texte.matchAll(/\]\(([^)#]+)(#[^)]*)?\)/g)].map((m) => m[1]).filter((l) => !/^https?:/.test(l));
  assert.ok(liens.length >= 10, "trop peu de liens relatifs relevés");
  for (const lien of liens) {
    assert.ok(existsSync(resolve(dirname(CAHIER), lien)), `lien cassé : ${lien}`);
  }
});

test("motifs des modes désactivés recopiés du code livré", () => {
  const code = readFileSync(resolve(RACINE, "apps/web/src/modules/geodata/panneaux/source/modes-presentation.ts"), "utf8");
  for (const mode of ["diagramme", "serie", "profil"]) {
    const m = code.match(new RegExp(`${mode}: \\{ disponible: false, motif: "([^"]+)" \\}`));
    assert.ok(m, `mode ${mode} : motif fixe introuvable ; s'il est devenu disponible, relire le cahier`);
    assert.ok(texte.includes(`« ${m[1]} »`), `motif du mode ${mode} absent ou différent : ${m[1]}`);
  }
  // SRC-4d : le mode 3D est raccordé (adaptateur-3d.ts) ; ses motifs viennent du catalogue motifsModeTroisD.
  assert.match(code, /"3d": modeTroisDSource\(/, "mode 3D : raccord SRC-4d introuvable, relire le cahier");
  const messages = readFileSync(resolve(RACINE, "apps/web/src/modules/geodata/panneaux/source/messages.ts"), "utf8");
  const bloc = messages.match(/export const motifsModeTroisD = \{([\s\S]*?)\} as const;/);
  assert.ok(bloc, "catalogue motifsModeTroisD introuvable");
  const motifs3d = [...bloc[1].matchAll(/: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(motifs3d.length >= 4, "motifs 3D trop peu nombreux");
  for (const motif of motifs3d) assert.ok(texte.includes(`« ${motif} »`), `motif 3D absent ou différent : ${motif}`);
});

test("mappage HCP du scénario 10.2 aligné sur la fiche communale", () => {
  const fiche = JSON.parse(readFileSync(resolve(RACINE, "docs/geodata/sources/hcp-rgph2024-population-communes.json"), "utf8"));
  const trouver = (o) => (o && typeof o === "object" ? (o.signes ?? Object.values(o).map(trouver).find(Boolean)) : undefined);
  const signes = trouver(fiche);
  assert.ok(signes, "signes introuvables dans la fiche HCP");
  const tableau = section("10.2").split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Cas amont"));
  const attendu = { "Sans objet": [signes["…"], signes["_"]], "Indisponible": [signes["."]], "Non publiée": [signes.vide] };
  for (const [cas, motifs] of Object.entries(attendu)) {
    const ligne = tableau.find((l) => l.startsWith(`| ${cas} |`));
    assert.ok(ligne, `ligne « ${cas} » absente`);
    const livre = ligne.split("|").map((c) => c.trim())[3];
    for (const motif of new Set(motifs)) assert.equal(livre, `\`${motif}\``, `${cas} : mappage du cahier différent de la fiche`);
  }
});
