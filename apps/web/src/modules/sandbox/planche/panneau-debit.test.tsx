/** Skrine · débit imprimable : mêmes cellules que le CSV de découpe, même rendu HTML que les nomenclatures (F11). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { csvDebit, csvDebitPanneaux, modeleVide, modifierAnnotations, type LigneDebit, type LignePanneau } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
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

const profil = (designation: string, masse: number | null): LigneDebit => ({
  cle: designation, reperes: ["P1", "P2"], designation, nombre: 2, longueurUnitaire: 1.2345, longueurTotale: 2.469, angles: [90, 45],
  source: { genre: "saisie" }, masse, origineMasse: "", motifMasse: { genre: "sans-source" }, miseAEchelle: false, occurrences: ["a", "b"], chemins: [["a"], ["b"]],
});
const profiles = [profil("Montant", 3.4567), profil("Traverse", null)];

function fenetre() {
  const ecrit: string[] = [];
  let apres: () => void = () => {};
  const f: FenetreImpression & { ecrit: string[]; fin: () => void } = { ecrit, document: { open: vi.fn(), write: (h: string) => void ecrit.push(h), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn(),
    addEventListener: (_type, e) => { apres = e; }, fin: () => apres() };
  return f;
}

describe("Skrine · débit imprimable", () => {
  it("mêmes lignes et mêmes nombres que le CSV, ligne mise à l'échelle écartée, quantité totale en pied", () => {
    const tableau = tableauDebitImprimable("panneaux", [], { lignes, nomMatiere })!;
    const csv = csvDebitPanneaux(modele, lignes).slice(1).trim().split("\r\n").map((l) => l.split(";"));
    // Mêmes colonnes que le CSV ; à l'impression, les chants sont nommés en toutes lettres (L1 et l1 se confondaient).
    expect(tableau.entetes.slice(0, 8)).toEqual(csv[0]!.slice(0, 8));
    // Mêmes nombres que le CSV, écrits avec la virgule en français.
    expect(tableau.lignes.map((l) => l.map((c) => String(c).replace(",", ".")))).toEqual(csv.slice(1));
    expect(tableau.lignes[0]!.slice(3, 6)).toEqual(["19,0", "798,4", "398,0"]);
    expect(tableau.lignes[0]![8]).toBe("Chêne <massif> 2,0");
    expect(tableau.lignes.map((l) => l[1])).toEqual(["Dessus", "Joue <b>"]);
    expect(tableau.total?.[0]).toBe("Total");
    expect(tableau.total?.[tableau.entetes.indexOf("Quantité")]).toBe("3");
    // La pièce mise à l'échelle n'est pas débitée, mais la feuille la compte et la nomme, à côté du total.
    expect(tableau.total?.[1]).toBe("+ 1 pièce non évaluée, voir sous le tableau");
    expect(tableau.notes).toEqual(["Non débitée : 1 pièce mise à l’échelle, cotes de découpe non évaluées : P1 Plateau étiré."]);
    const seule = tableauDebitImprimable("panneaux", [], { lignes: [lignes[2]!], nomMatiere })!;
    expect(seule.lignes).toEqual([]);
    expect(seule.notes).toHaveLength(1);
    expect(tableauDebitImprimable("panneaux", [], { lignes: [], nomMatiere })).toBeNull();
    expect(tableauDebitImprimable("panneaux", [], { lignes: [ligne("Dessus", 1)], nomMatiere })!.notes).toEqual([]);
    // Accord : deux pièces, sans « (s) » ; titres des chants distincts à la lecture.
    const deux = tableauDebitImprimable("panneaux", [], { lignes: [ligne("Dessus", 1), ligne("Plateau", 2, { miseAEchelle: true })], nomMatiere })!;
    expect(deux.total?.[1]).toBe("+ 2 pièces non évaluées, voir sous le tableau");
    expect(deux.notes).toEqual(["Non débitées : 2 pièces mises à l’échelle, cotes de découpe non évaluées : P1 Plateau × 2."]);
    expect(deux.entetes.slice(8)).toEqual(["Chant longueur 1", "Chant longueur 2", "Chant largeur 1", "Chant largeur 2"]);
  });
  it("impression : HTML commun écrit dans une fenêtre dédiée, imprimée puis refermée, textes échappés", () => {
    const f = fenetre();
    expect(imprimerTableau(tableauDebitImprimable("panneaux", [], { lignes, nomMatiere })!, () => f)).toBe(true);
    const html = f.ecrit.join("");
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("Joue &lt;b&gt;");
    expect(html).toContain("Chêne &lt;massif&gt; 2,0");
    expect(html).not.toContain("<td>Plateau");
    expect(html).toContain("<p>Non débitée : 1 pièce mise à l’échelle, cotes de découpe non évaluées : P1 Plateau étiré.</p>");
    expect(f.print).toHaveBeenCalledOnce();
    // Refermée à la fin de l'impression seulement (téléphone : print() rend la main avant la fin).
    expect(f.close).not.toHaveBeenCalled();
    f.fin();
    expect(f.close).toHaveBeenCalledOnce();
    expect(imprimerTableau(tableauDebitImprimable("panneaux", [], { lignes, nomMatiere })!, () => null)).toBe(false);
  });
  it("profilés : mêmes cellules et même pied que le CSV, masse absente « non évaluée », source écrite", () => {
    const tableau = tableauDebitImprimable("profiles", profiles, { lignes: [], nomMatiere })!;
    const csv = csvDebit(profiles).slice(1).trim().split("\r\n").map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
    expect(tableau.entetes).toEqual(csv[0]);
    const point = (c: string | number, i: number) => (i >= 3 ? String(c).replace(/,/g, ".") : String(c));
    expect(tableau.lignes.map((l) => l.map(point))).toEqual(csv.slice(1, -1));
    // Même pied que le CSV ; le nombre de lignes s'accorde (« 2 lignes ») là où le CSV garde « ligne(s) ».
    expect(tableau.total?.map((c, i) => (i === 1 ? String(c).replace("2 lignes", "2 ligne(s)") : String(c).replace(/,/g, ".")))).toEqual(csv.at(-1)!.map((c) => c));
    expect(tableau.lignes[0]!.slice(3, 5)).toEqual(["1,235", "2,469"]);
    expect(tableauDebitImprimable("profiles", [], { lignes, nomMatiere })).toBeNull();
  });
  it("en anglais : en-têtes, fil et pied dans la langue de l'écran, nombres inchangés", () => {
    expect(t("planche.debit.imprimer.col.quantite", {}, "en")).toBe("Quantity");
    expect(t("planche.debit.imprimer.fil.longueur", {}, "en")).toBe("length");
    expect(t("planche.debit.imprimer.lignes", { n: "2" }, "en")).toBe("2 lines");
    expect(t("planche.debit.imprimer.col.chant-l1", {}, "en")).toBe("Edge, width 1");
  });
  it("bouton Imprimer avec son icône dans la barre des deux onglets, désactivé sans ligne", () => {
    const rendre = (onglet: "profiles" | "panneaux", l: readonly LignePanneau[], p: readonly LigneDebit[] = []) => renderToStaticMarkup(createElement(PanneauDebit, {
      lignes: p, panneaux: { lignes: l, totaux: [], chants: [], nomMatiere, onMatiere: vi.fn() }, assemblages: { lignes: [], onSelection: vi.fn(), onModifier: vi.fn(), onRetirer: vi.fn() }, reglages: { ...REGLAGES_DEBIT_DEFAUT, onglet },
      onReglages: vi.fn(), onLigne: vi.fn(), executer: vi.fn(), disponibilite: () => ({ disponible: true, motif: null }), lecture: false, note: null,
    }));
    expect(rendre("panneaux", lignes)).toMatch(/<button type="button" title="Imprimer le débit"[^>]*data-planche-debit-imprimer[^>]*>[\s\S]*?printer[\s\S]*?Imprimer</);
    expect(rendre("panneaux", [])).toMatch(/<button type="button" disabled=""[^>]*data-planche-debit-imprimer/);
    expect(rendre("profiles", lignes, profiles)).toMatch(/<button type="button" title="Imprimer le débit"[^>]*data-planche-debit-imprimer/);
    expect(rendre("profiles", lignes)).toMatch(/<button type="button" disabled=""[^>]*data-planche-debit-imprimer/);
  });
});
