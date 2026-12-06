import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireModelePlanche, type Modele } from "@parcours/sandbox-planche-model";
import { FicheObjetUi } from "./fiche-objet-ui";

const fixture = JSON.parse(readFileSync(new URL("../../../../e2e/fixtures/planche-fiches-objets.json", import.meta.url), "utf8")) as
  { readonly modele: Modele; readonly banquette: string; readonly console: string };
const modele = lireModelePlanche(fixture.modele)!;
const func = () => {};
const libelles = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "Numéro", indice: "Indice", echelles: "Échelles", vueDessus: "Dessus" };
const afficher = (selection: readonly string[], lecture = false) => renderToStaticMarkup(
  <FicheObjetUi modele={modele} selection={selection} lecture={lecture} libelles={libelles}
    projet="Recette" onFermer={func} onPreparer={func} onPdf={func} />,
);

describe("F10.C2.1 — section Feuilles", () => {
  it("propose le mode sélection, ne permet aucune création sans coupe et ne déclenche pas l’export", () => {
    const h = afficher([fixture.banquette]);
    expect(h).toContain('data-planche-fiche-objet="true"');
    expect(h).toMatch(/value="selection" selected/);
    expect(h).toMatch(/disabled="" data-planche-fiche-verifier="true"/);
    expect(h).toMatch(/disabled="" data-planche-fiche-preparer="true"/);
    expect(h).not.toContain("data-planche-fiche-pdf");
  });
  it("le catalogue expose les occurrences choisies et la lecture ne permet pas de les modifier", () => {
    const h = afficher([fixture.banquette,fixture.console], true);
    expect(h).toMatch(/value="catalogue" selected/);
    expect(h).toContain("Banquette test");
    expect(h).toContain("Console test");
    expect(h).toContain(`data-planche-fiche-composant="${fixture.console}"`);
    expect(h).toMatch(/type="checkbox" disabled=""/);
  });
});
