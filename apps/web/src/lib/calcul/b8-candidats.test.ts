import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

/**
 * B8.0 (CE-08) : la fiche de cadrage classe chaque Worker du navigateur et ne cite que des fichiers qui existent. Un Worker
 * ajouté sans être classé, ou un candidat déplacé, fait échouer l'essai : la fiche doit suivre le code.
 */
const RACINE = fileURLToPath(new URL("../../../../../", import.meta.url));
const FICHE = "docs/workstreams/moteur-3d/ce-08/B8-CADRAGE.md";
const SECTION_WORKERS = "## 2. Inventaire des Workers du navigateur";
const SECTION_CANDIDATS = "## 3. Candidats par module";

function section(texte: string, titre: string): string {
  const debut = texte.indexOf(titre);
  if (debut < 0) throw new Error(`Section absente de ${FICHE} : ${titre}`);
  const suite = texte.indexOf("\n## ", debut + titre.length);
  return texte.slice(debut, suite < 0 ? undefined : suite);
}

function workers(dossier: string): string[] {
  const trouves: string[] = [];
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name);
    if (entree.isDirectory()) {
      if (entree.name !== "node_modules") trouves.push(...workers(chemin));
    } else if (entree.name.endsWith(".worker.ts")) {
      trouves.push(relative(RACINE, chemin).split(sep).join("/"));
    }
  }
  return trouves;
}

const fiche = readFileSync(join(RACINE, FICHE), "utf8");
const cites = (texte: string): string[] => [...texte.matchAll(/`((?:apps|packages)\/[^`\s]+\.(?:ts|tsx|mts))`/g)].map((m) => m[1]!);

test("B8.0 : chaque Worker du navigateur est classé dans la fiche de cadrage", () => {
  const classes = new Set(cites(section(fiche, SECTION_WORKERS)));
  const presents = workers(join(RACINE, "apps/web/src")).sort();
  expect(presents.length).toBeGreaterThan(0);
  expect(presents.filter((w) => !classes.has(w))).toEqual([]);
});

test("B8.0 : la fiche ne cite que des fichiers présents", () => {
  const tous = [...cites(section(fiche, SECTION_WORKERS)), ...cites(section(fiche, SECTION_CANDIDATS))];
  expect(tous.length).toBeGreaterThan(0);
  expect(tous.filter((f) => !existsSync(join(RACINE, f)))).toEqual([]);
});

test("B8.0 : la colonne « Protocole commun » suit la présence de brancher( dans chaque Worker", () => {
  const lignes = section(fiche, SECTION_WORKERS).split("\n").filter((l) => /^\| `apps\//.test(l));
  expect(lignes.length).toBeGreaterThan(0);
  const ecarts = lignes.flatMap((l) => {
    const colonnes = l.split("|").map((c) => c.trim());
    const fichier = /`([^`]+)`/.exec(colonnes[1] ?? "")?.[1] ?? "";
    const declare = /^(oui|non)\b/.exec(colonnes[3] ?? "")?.[1];
    const reel = readFileSync(join(RACINE, fichier), "utf8").includes("brancher(") ? "oui" : "non";
    return declare === reel ? [] : [`${fichier} : fiche « ${declare ?? "?"} », code « ${reel} »`];
  });
  expect(ecarts).toEqual([]);
});
