/** Métré classé du chiffrage, dans le vrai processus séparé (sources TypeScript, lanceur de développement). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, copier, ecrireClassementMetre, grouper, lignesChiffrables, lireModelePlanche, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { avecPlaceDeLecture, DEMANDES_MAX } from "./lecture-a-part.js";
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
    expect(await lignesMetreClasseHorsFil("a", JSON.stringify(m))).toEqual({ ok: true, lignes: JSON.parse(JSON.stringify(lignesChiffrables(m, "metre-classe"))) });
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
    expect(await avecPlaceDeLecture("a", () => lignesMetreClasseHorsFil("a", texte))).toEqual({ ok: false, motif: "chiffrage_deja_en_cours" });
    // D'autres comptes occupent toutes les places : là, c'est bien le serveur qui est occupé.
    let finir = () => {};
    const fin = new Promise<void>((r) => { finir = r; });
    const autres = Array.from({ length: DEMANDES_MAX }, (_, i) => avecPlaceDeLecture(`autre-${i}`, (tour) => tour(() => fin)));
    expect(await lignesMetreClasseHorsFil("a", texte)).toEqual({ ok: false, motif: "chiffrage_occupe" });
    finir();
    await Promise.all(autres);
    expect(await lignesMetreClasseHorsFil("a", texte, { signal: AbortSignal.abort() })).toEqual({ ok: false, motif: "chiffrage_indisponible" });
  }, 60_000);
});
