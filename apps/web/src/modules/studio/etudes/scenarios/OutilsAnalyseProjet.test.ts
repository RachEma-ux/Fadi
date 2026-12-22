import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { nouvelleSaisieEconomique } from "../economie/ScenarioEconomique";
import { OutilsAnalyseProjet, type BrouillonAnalyseProjet } from "./OutilsAnalyseProjet";
import { scenarioVide } from "./comparaison-scenarios";

const reprise: BrouillonAnalyseProjet = {
  projectId: "projet-recette",
  compteId: "compte-recette",
  economie: { ...nouvelleSaisieEconomique(), devise: "MAD" },
  scenarioA: { ...scenarioVide(), nom: "Variante conservée A" },
  scenarioB: { ...scenarioVide(), nom: "Variante conservée B" },
};

function rendre(compteId: string, projectId: string) {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(OutilsAnalyseProjet, {
      compteId, projectId, reprise, memoriserRetour: () => {}, consommerRetour: () => {},
    })),
  );
}

describe("Reprise locale au retour de Studio 05", () => {
  it("restaure les trois saisies du même dossier avec un seul titre et sans ancienne comparaison", () => {
    const html = rendre(reprise.compteId, reprise.projectId);
    expect(html).toContain('href="/studio/analyse-sites?onglet=analyser"');
    expect(html).toContain('value="MAD"');
    expect(html).toContain('value="Variante conservée A"');
    expect(html).toContain('value="Variante conservée B"');
    expect(html.match(/<summary data-studio-analyse-economique-titre=/g)).toHaveLength(1);
    expect(html).not.toContain("data-studio-comparaison-resultats");
  });

  it.each([
    ["autre compte", "compte-voisin", reprise.projectId],
    ["autre projet", reprise.compteId, "projet-voisin"],
  ])("écarte une reprise du mauvais dossier (%s)", (_nom, compteId, projectId) => {
    const html = rendre(compteId, projectId);
    expect(html).not.toContain('value="MAD"');
    expect(html).not.toContain("Variante conservée");
    expect(html).not.toContain("data-studio-comparaison-resultats");
  });
});
