/** Skrine · débit imprimable : mêmes cellules que le CSV de découpe, même rendu HTML que les nomenclatures (F11). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { csvDebitPanneaux, modeleVide, modifierAnnotations, type LignePanneau } from "@parcours/sandbox-planche-model";
import { imprimerTableau, type FenetreImpression } from "./imprimer-tableau";
import { PanneauDebit, tableauDebitImprimable } from "./panneau-debit";
import { REGLAGES_DEBIT_DEFAUT } from "./reglages-debit";

const ligne = (designation: string, nombre: number, plus: Partial<LignePanneau> = {}): LignePanneau => ({
  cle: designation, reperes: ["P1"], designation, nombre, longueur: 0.8, largeur: 0.4, epaisseur: 0.019,
  debit: { longueur: 0.7984, largeur: 0.398 }, materiau: "chene", chants: { L1: { epaisseur: 0.002, matiere: "Chêne <massif>" } },
  fil: "longueur", filVerrouille: true, epaisseurDiffere: false, miseAEchelle: false, occurrences: ["o"], chemins: [["o"]], ...plus,
});
const lignes = [ligne("Dessus", 1), ligne("Joue <b>", 2), ligne("Plateau étiré", 1, { miseAEchelle: true })];
const modele = modifierAnnotations(modeleVide(), (a) => { a.materiaux["chene"] = { id: "chene", nom: "Chêne plaqué 19", couleur: "#c8a070" }; }).modele;
const nomMatiere = (id: string) => modele.annotations?.materiaux?.[id]?.nom ?? id;

function fenetre() {
  const ecrit: string[] = [];
  const f: FenetreImpression & { ecrit: string[] } = { ecrit, document: { open: vi.fn(), write: (h: string) => void ecrit.push(h), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  return f;
}

describe("Skrine · débit imprimable", () => {
  it("mêmes lignes et mêmes nombres que le CSV, ligne mise à l'échelle écartée, quantité totale en pied", () => {
    const tableau = tableauDebitImprimable({ lignes, nomMatiere })!;
    const csv = csvDebitPanneaux(modele, lignes).slice(1).trim().split("\r\n").map((l) => l.split(";"));
    expect([tableau.entetes, ...tableau.lignes]).toEqual(csv);
    expect(tableau.lignes.map((l) => l[1])).toEqual(["Dessus", "Joue <b>"]);
    expect(tableau.total?.[0]).toBe("Total");
    expect(tableau.total?.[tableau.entetes.indexOf("Quantité")]).toBe("3");
    expect(tableauDebitImprimable({ lignes: [lignes[2]!], nomMatiere })).toBeNull();
  });
  it("impression : HTML commun écrit dans une fenêtre dédiée, imprimée puis refermée, textes échappés", () => {
    const f = fenetre();
    expect(imprimerTableau(tableauDebitImprimable({ lignes, nomMatiere })!, () => f)).toBe(true);
    const html = f.ecrit.join("");
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("Joue &lt;b&gt;");
    expect(html).toContain("Chêne &lt;massif&gt; 2.0");
    expect(html).not.toContain("Plateau");
    expect(f.print).toHaveBeenCalledOnce();
    expect(f.close).toHaveBeenCalledOnce();
    expect(imprimerTableau(tableauDebitImprimable({ lignes, nomMatiere })!, () => null)).toBe(false);
  });
  it("bouton Imprimer avec son icône dans la barre de l'onglet Panneaux seulement", () => {
    const rendre = (onglet: "profiles" | "panneaux", l: readonly LignePanneau[]) => renderToStaticMarkup(createElement(PanneauDebit, {
      lignes: [], panneaux: { lignes: l, totaux: [], chants: [], nomMatiere, onMatiere: vi.fn() }, reglages: { ...REGLAGES_DEBIT_DEFAUT, onglet },
      onReglages: vi.fn(), onLigne: vi.fn(), executer: vi.fn(), disponibilite: () => ({ disponible: true, motif: null }), lecture: false, note: null,
    }));
    expect(rendre("panneaux", lignes)).toMatch(/<button type="button" title="Imprimer le débit des panneaux"[^>]*data-planche-debit-imprimer[^>]*>[\s\S]*?printer[\s\S]*?Imprimer</);
    expect(rendre("panneaux", [lignes[2]!])).toMatch(/<button type="button" disabled=""[^>]*data-planche-debit-imprimer/);
    expect(rendre("profiles", lignes)).not.toContain("data-planche-debit-imprimer");
  });
});
