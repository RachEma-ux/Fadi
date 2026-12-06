import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { OngletsNomenclatures, PanneauNomenclatures } from "./panneau-nomenclatures";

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
