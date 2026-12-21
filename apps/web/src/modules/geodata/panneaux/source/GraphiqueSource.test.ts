import type { TableauGraphiable } from "@parcours/geodata-model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PyramideSvg, VentilationAvecGraphique } from "../GraphiqueFiche";

function ventilationSvg(t: TableauGraphiable): string {
  const rendu = renderToStaticMarkup(createElement(VentilationAvecGraphique, { t, titre: "Ventilation témoin", tableau: null }));
  const svg = rendu.match(/<svg[\s\S]*?<\/svg>/)?.[0];
  expect(svg).toBeDefined();
  return svg!;
}

describe("SVG natifs de la fiche territoriale, hors panneau Source", () => {
  it("conserve le rendu des barres avec les options par défaut", () => {
    const t: TableauGraphiable = {
      colonnes: [{ milieu: "ensemble", sexe: "ensemble" }],
      lignes: [{ modalite: "Unité", cellules: [{ valeur: 12 }] }, { modalite: "Autres", cellules: [{ valeur: null }] }],
    };
    expect(ventilationSvg(t)).toMatchSnapshot();
  });

  it("conserve le rendu de la pyramide avec les options par défaut", () => {
    const t: TableauGraphiable = {
      colonnes: [{ milieu: "ensemble", sexe: "masculin" }, { milieu: "ensemble", sexe: "feminin" }],
      lignes: ["0-4 ans", "5-9 ans", "10-14 ans", "15-19 ans", "20-24 ans"].map((modalite, i) => ({ modalite,
        cellules: [{ valeur: 10 + 2 * i }, { valeur: i === 2 ? null : 12 + i }],
      })),
    };
    expect(ventilationSvg(t)).toMatchSnapshot();
  });
});

it("centre la pyramide native sur la largeur fournie par Source", () => {
  const rendu = renderToStaticMarkup(createElement(PyramideSvg, {
    titre: "Pyramide témoin", tranches: [{ libelle: "0-4 ans", masculin: 10, feminin: null }], max: 10, largeurSvg: 318,
  }));
  expect(rendu).toContain('viewBox="0 0 318 26"');
  expect(rendu).toContain('<text x="159"');
});
