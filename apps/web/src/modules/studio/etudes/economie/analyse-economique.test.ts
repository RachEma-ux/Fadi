import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PageAnalyseEconomique, { nouvelleSaisieEconomique, ScenarioEconomique, type SaisieEconomique } from "./AnalyseEconomique";

const rendreScenario = (saisie: SaisieEconomique) => renderToStaticMarkup(createElement(ScenarioEconomique, { saisie, modifier: vi.fn() }));

describe("S02 : analyse économique temporaire", () => {
  it("présente les sources non qualifiées et ouvre une session sans hypothèses préremplies", () => {
    const html = renderToStaticMarkup(createElement(PageAnalyseEconomique));
    expect(html).toContain("Session temporaire");
    const sources = html.match(/<details[^>]+>/)?.[0];
    expect(sources).toContain('data-etat="non-qualifie"');
    expect(sources).not.toMatch(/\sopen(?:[\s=>])/);
    expect(html).toContain("Source qualifiée absente de cette étude.");
    expect(html).toContain("Programme non rattaché à cette session.");
    expect(html).toMatch(/<fieldset[^>]*data-studio-scenario-economique[^>]*data-etat="vide"/);
    expect(html).toContain('data-studio-scenario-van="">Non évaluée');
    expect(html).toContain('data-studio-scenario-tri="">Non évaluée');
    expect(html).not.toContain('value="MAD"');
    expect(html.match(/data-studio-scenario-flux=/g)).toHaveLength(2);
  });

  it("affiche le motif d'une saisie incomplète et calcule avec un taux nul explicite", () => {
    const saisie: SaisieEconomique = { devise: "MAD", periode: "annee", taux: "0", flux: ["-100", ""] };
    const incomplet = rendreScenario(saisie);
    expect(incomplet).toContain('data-etat="saisi"');
    expect(incomplet).toContain("Complétez les flux saisis.");
    expect(incomplet).not.toContain("10 MAD");

    const complet = rendreScenario({ ...saisie, flux: ["-100", "110"] });
    expect(complet).toContain('data-etat="evalue"');
    expect(complet).toContain('data-studio-scenario-van="" translate="no">10 MAD');
    expect(complet).toContain('data-studio-scenario-tri="" translate="no">10 %');
  });

  it("désactive l'ajout au plafond de périodes sans écraser le dernier flux", () => {
    const saisie = nouvelleSaisieEconomique();
    expect(nouvelleSaisieEconomique().flux).not.toBe(saisie.flux);
    const complete = rendreScenario({ ...saisie, flux: [...Array<string>(60).fill(""), "0"] });
    expect(complete.match(/data-studio-scenario-flux=/g)).toHaveLength(61);
    expect(complete).toContain('data-studio-scenario-flux="60" value="0"');
    expect(complete).toContain('disabled="">Ajouter une période');
    expect(rendreScenario(saisie)).toContain('disabled="">Retirer la dernière période');
  });
});
