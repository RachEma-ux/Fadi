/** Métré classé du chiffrage, dans le vrai processus séparé (sources TypeScript, lanceur de développement). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { affecterMetreClasse, ajouterRectangle, copier, definirSeuilBaies, ecrireClassementMetre, grouper, lignesChiffrables, lireModelePlanche, modeleVide, poserMurs, v3 } from "@parcours/sandbox-planche-model";
import { avecPlaceDeLecture } from "./lecture-a-part.js";
import { lignesMetreClasseHorsFil } from "./metre-classe-calcul.js";

const categorie = { id: "cat1", lot: "Structure", codeOuvrage: "A", libelle: "Compartiments", unite: "m³" as const };
function temoin() {
  const m = lireModelePlanche(JSON.parse(readFileSync(new URL("../../../web/e2e/donnees/planche-metres-modele.json", import.meta.url), "utf8")))!;
  return ecrireClassementMetre(m, { version: 1, categories: [categorie], regles: [], affectations: ["o28", "o39"].map(id => ({ chemin: [id], categorieId: "cat1" })) })!;
}
/** Plus de 100 000 unités : la garde des agents refuse, celle de l'écran accepte. */
function grand() {
  let m = modeleVide();
  for (let i = 0; i < 100; i++) m = ajouterRectangle(m, v3(2 * i, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  let entites = Object.keys(m.racine.faces);
  for (const [axe, n] of [[v3(0, 3, 0), 10], [v3(0, 0, 3), 13]] as const) {
    const g = grouper(m, entites, { nom: "Dalles", genre: "composant" });
    m = g.modele;
    for (let k = 1; k < n; k++) m = copier(m, [g.occurrence], v3(axe.x * k, axe.y * k, axe.z * k)).modele;
    entites = Object.keys(m.racine.occurrences);
  }
  return ecrireClassementMetre(m, { version: 1, categories: [{ ...categorie, unite: "m" }], regles: [], affectations: entites.map(id => ({ chemin: [id], categorieId: "cat1" })) })!;
}

describe("métré classé du chiffrage hors de l'API", () => {
  it("rend les mêmes lignes que le calcul direct", async () => {
    const m = temoin();
    expect(await lignesMetreClasseHorsFil("a", JSON.stringify(m))).toEqual({ ok: true, lignes: JSON.parse(JSON.stringify(lignesChiffrables(m, "metre-classe"))), seuilBaies: null });
  }, 60_000);

  it("rend le seuil des baies et les murs qui se recouvrent", async () => {
    const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0)], [v3(4.9, 0, 0), v3(8.9, 0, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" });
    if (!r.ok) throw Error("murs");
    const classe = ecrireClassementMetre(definirSeuilBaies(r.modele, 2)!, { version: 1, categories: [{ ...categorie, unite: "m²" }], regles: [], affectations: [], seuilBaies: 2 })!;
    const m = affecterMetreClasse(classe, r.ids.map(id => [r.modele.annotations!.murs![id]!.occurrence]), "cat1")!;
    expect(await lignesMetreClasseHorsFil("a", JSON.stringify(m))).toMatchObject({ ok: true, seuilBaies: 2, lignes: [{ mursRecouverts: { nombre: 2, surface: "0.3" } }] });
  }, 60_000);

  it("évalue un modèle que la garde des agents refuse", async () => {
    const m = grand();
    expect(lignesChiffrables(m, "metre-classe")).toBeNull();
    const r = await lignesMetreClasseHorsFil("a", JSON.stringify(m));
    expect(r.ok && r.lignes.map(l => l.grandeurs)).toEqual([[{ unite: "m", quantite: "52000" }]]);
  }, 60_000);

  it("refus motivés, jamais une quantité : modèle illisible, délai, panne, compte déjà servi, demande fermée", async () => {
    const texte = JSON.stringify(temoin());
    expect(await lignesMetreClasseHorsFil("a", "{}")).toEqual({ ok: false, motif: "portee_indisponible" });
    expect(await lignesMetreClasseHorsFil("a", texte, { delaiMs: 1 })).toEqual({ ok: false, motif: "chiffrage_delai" });
    expect(await lignesMetreClasseHorsFil("a", texte, { cible: new URL("../testing/metre-classe-panne.mjs", import.meta.url) })).toEqual({ ok: false, motif: "chiffrage_indisponible" });
    expect(await avecPlaceDeLecture("a", () => lignesMetreClasseHorsFil("a", texte))).toEqual({ ok: false, motif: "chiffrage_occupe" });
    expect(await lignesMetreClasseHorsFil("a", texte, { signal: AbortSignal.abort() })).toEqual({ ok: false, motif: "chiffrage_indisponible" });
  }, 60_000);
});
