import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { nomsOccurrences, OngletsNomenclatures, PanneauNomenclatures } from "./panneau-nomenclatures";

it("affiche les trois onglets sans renommer le panneau historique", () => {
  const html = renderToStaticMarkup(createElement(OngletsNomenclatures,{ouvert:"matieres",onChoisir:vi.fn()}));
  expect(html).toContain('data-planche-f11-onglet="metres"');
  expect(html).toContain('data-planche-f11-onglet="composants"');
  expect(html).toContain('aria-pressed="true" data-planche-f11-onglet="matieres"');
});
it("affiche une ligne Sans matière en m² et le contrôle d'export dans le vrai panneau", () => {
  const modele=ajouterRectangle(modeleVide(),v3(0,0,0),v3(2,0,0),v3(0,3,0)).modele;
  const html=renderToStaticMarkup(createElement(PanneauNomenclatures,{onglet:"matieres",modele,portee:"tout",
    selection:[],chemin:[],visible:undefined,nombreChoisis:0,onPortee:vi.fn(),onMontrer:vi.fn(),onExporter:vi.fn()}));
  expect(html).toContain('data-planche-f11-matiere="sans"');
  expect(html).toContain("Sans matière");
  expect(html).toContain("6 m²");
  expect(html).toContain("data-planche-f11-csv");
});

it("F11 · export HTML et Markdown à côté du CSV : mêmes lignes et mêmes nombres, chacun avec son icône", async () => {
  const { fichierNomenclature } = await import("./panneau-nomenclatures");
  const tableau = { titre: "Nomenclature des matières", langue: "fr" as const, entetes: ["Matière", "Surface", "Faces", "Objets"],
    lignes: [["Sans <matière>", "6", 1, 1], ["Bois", "1234,5", 2, 1]], total: ["Total", "1240,5", 3, 2] };
  const csv = fichierNomenclature("csv", tableau, "matieres");
  const html = fichierNomenclature("html", tableau, "matieres");
  const md = fichierNomenclature("markdown", tableau, "matieres");
  expect([csv.nom, html.nom, md.nom]).toEqual(["matieres.csv", "matieres.html", "matieres.md"]);
  expect([csv.type, html.type, md.type]).toEqual(["text/csv;charset=utf-8", "text/html;charset=utf-8", "text/markdown;charset=utf-8"]);
  for (const n of ["6", "1234,5", "1240,5"]) {
    expect(csv.contenu).toContain(`"${n}"`);
    expect(html.contenu).toContain(`<td>${n}</td>`);
    expect(md.contenu).toContain(`| ${n} |`);
  }
  expect(html.contenu).toContain("Sans &lt;matière&gt;");
  const modele=ajouterRectangle(modeleVide(),v3(0,0,0),v3(2,0,0),v3(0,3,0)).modele;
  const panneau=renderToStaticMarkup(createElement(PanneauNomenclatures,{onglet:"matieres",modele,portee:"tout",
    selection:[],chemin:[],visible:undefined,nombreChoisis:0,onPortee:vi.fn(),onMontrer:vi.fn(),onExporter:vi.fn()}));
  // À 390 px, les trois exports tiennent sur une ligne : barre souple (retour à la ligne seulement faute de place).
  const barre = panneau.slice(panneau.indexOf("data-planche-f11-exports"));
  expect(panneau).toContain('<div class="planche-debit-barre" role="toolbar" aria-label="Exporter la nomenclature" data-planche-f11-exports="true">');
  expect(barre.slice(0, barre.indexOf("</div>"))).toMatch(/data-planche-f11-csv[\s\S]*data-planche-f11-html[\s\S]*data-planche-f11-markdown/);
  for (const [attribut, icone] of [["csv","file-type-csv"],["html","file-type-html"],["markdown","file-description"]] as const) {
    expect(panneau).toMatch(new RegExp(`data-planche-f11-${attribut}[^>]*>[\\s\\S]*?${icone}`));
  }
});

it("F11 · composants dans un document lu : les noms affichés, dans l'ordre, les identiques comptés, aucun code", () => {
  expect(nomsOccurrences([{ nom: "Table" }, { nom: "Table du salon" }, { nom: "Table" }])).toBe("Table × 2, Table du salon");
  expect(nomsOccurrences([])).toBe("");
});
