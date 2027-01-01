import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { familles, modes, vues } from "./choix";
import { estOnglet, onglets, type Onglet } from "./navigation";

// ASP-L16-4, QA-03 : le manifeste de référence et le plan d'implémentation sont lus, jamais recopiés dans l'application.
const dossier = new URL("../../../../../../Studio/05 Analyse de sites de projets/", import.meta.url);
const manifeste = JSON.parse(readFileSync(new URL("Fadi-05-Reference-Manifest.json", dossier), "utf8")) as {
  navigation: { id: string; number: string; label: string }[];
  boards: { id: string; title: string; tab: string }[];
  analysisFamilies: { id: string; short: string }[];
  modes: string[];
  views: string[];
};
const plan = readFileSync(new URL("Fadi-05-Plan-Implementation.md", dossier), "utf8");
const identifiant = (libelle: string) => (Object.keys(onglets) as Onglet[]).find(id => onglets[id] === libelle);

it("montre les sept écrans, les seize familles, les dix modes et les neuf vues du manifeste, dans leur ordre", () => {
  expect(Object.entries(onglets)).toEqual(manifeste.navigation.map(({ id, label }) => [id, label]));
  expect(manifeste.navigation.map(({ number }) => number)).toEqual(["00", "01", "02", "03", "04", "05", "06"]);
  expect(familles).toEqual(manifeste.analysisFamilies.map(({ short }) => short));
  expect(modes).toEqual(manifeste.modes);
  expect(vues).toEqual(manifeste.views);
  expect([familles.length, modes.length, vues.length]).toEqual([16, 10, 9]);
});

it("compte trente-quatre planches uniques, chacune avec un onglet existant pour destination", () => {
  expect(manifeste.boards.map(({ id }) => id))
    .toEqual(Array.from({ length: 34 }, (_, i) => `P${String(i + 1).padStart(2, "0")}`));
  expect(new Set(manifeste.boards.map(({ title }) => title)).size).toBe(34);
  expect(manifeste.boards.filter(({ tab }) => !estOnglet(identifiant(tab) ?? ""))).toEqual([]);
});

it("donne aux planches la même destination dans le manifeste et dans le plan", () => {
  const lignes = [...plan.matchAll(/^\| (P\d{2}) \| ([^|]+) \| ([^|]+) \|/gm)].map(([, id, title, tab]) => ({ id, title: title!.trim(), tab: tab!.trim() }));
  expect(lignes).toEqual(manifeste.boards.map(({ id, title, tab }) => ({ id, title, tab })));
});

it("laisse le Globe-Map sans planche : aucune trente-cinquième n'est inventée", () => {
  const nombres = Object.fromEntries(Object.entries(onglets).map(([id, libelle]) =>
    [id, manifeste.boards.filter(({ tab }) => tab === libelle).length]));
  expect(nombres).toEqual({ "globe-map": 0, cadrer: 1, donnees: 3, analyser: 20, comparer: 1, presenter: 6, livrer: 3 });
});
