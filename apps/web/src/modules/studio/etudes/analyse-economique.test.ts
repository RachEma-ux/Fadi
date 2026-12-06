import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AnalyseEconomique } from "./AnalyseEconomique";
import { ConsoleStudio } from "../console/ConsoleStudio";

const rendre = (etat: ComponentProps<typeof AnalyseEconomique>["etat"]) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(AnalyseEconomique, { etat })));

describe("S02 : interface sans donnée inventée", () => {
  it("scénario vide sans projet, états et trois catégories distinctes", () => {
    const html = rendre({ type: "sans-projet" });
    expect(html.match(/Non évaluée/g)).toHaveLength(6);
    expect(html).toContain("Exigence");
    expect(html).toContain("Hypothèses saisies");
    expect(html).toContain("Recommandation");
    expect(html).not.toContain('href="/studio/projets/');
    expect(html).not.toContain('value="MAD"');
  });
  it("réutilise les liens du dossier existant, sans exposer les archives ni le refus", () => {
    const html = rendre({ type: "prete", projectId: "courant", etudes: [
      { id: "ouverte", name: "Ouverte", archived: false },
      { id: "archivee", name: "Archivée", archived: true },
    ] });
    expect(html).toContain('href="/studio/projets/courant/etudes/ouverte"');
    expect(html).not.toContain("/archivee");
    expect(rendre({ type: "indisponible" })).not.toContain('href="/studio/projets/');
  });
  it("conserve cinq cartes historiques dans la Console", () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ConsoleStudio)));
    expect(html.match(/data-studio-console-carte=/g)).toHaveLength(5);
    expect(html).toContain("Analyse du Site de Projet");
    expect(html).toContain("Analyse Économique");
  });
});
