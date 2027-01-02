import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const lire = (fichier: string) => readFileSync(new URL(fichier, import.meta.url), "utf8");

it("lit uniquement le programme, le site et la limite d'emprise du projet, sans cache durable", () => {
  const lectures = lire("./lectures-projet.ts");
  expect(lectures).toContain('import { apiRequest,');
  expect(lectures).toContain('"/projects/" + encodeURIComponent(projectId)');
  expect(lectures).toContain('chemin + "/programme"');
  expect(lectures).toContain('chemin + "/steps/1/site/site-projet"');
  expect(lectures).toContain('chemin + "/limite-emprise"');
  expect(lectures).toContain('cache: "no-store"');
  expect(lectures).toContain("new AbortController()");
  expect(lectures).not.toMatch(/\b(?:fetch|useQuery|localStorage|sessionStorage|indexedDB)\b|\/geodata\/api|\bmethod:/);
});

it("garde les scénarios locaux et utilise la navigation canonique vers Studio 05", () => {
  const hote = lire("./OutilsAnalyseProjet.tsx");
  const panneau = lire("./ComparaisonScenarios.tsx");
  expect(hote).toContain('to={adresseAnalyse("analyser")}');
  // X-229 : seule une limite attestée, lue par l'hôte, se compare ; sinon le critère reste absent.
  expect(panneau).toContain('limite.type === "lu" && limite.valeur.etat === "attestee" ? limite.valeur : null');
  expect(panneau).toContain("comparerScenarios(scenarioA, scenarioB, retenue && {");
  expect(hote + panneau).not.toMatch(/\b(?:apiRequest|fetch|useQuery|localStorage|sessionStorage|indexedDB)\b/);
});
