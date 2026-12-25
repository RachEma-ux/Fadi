import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique, type PosteEconomique, type ScenarioEconomique as Scenario } from "@parcours/domain-model";
import PageAnalyseEconomique from "./AnalyseEconomique";
import { FluxEtude } from "./FluxEtude";
import { nouvelleSaisieEconomique, ScenarioEconomique, type SaisieEconomique } from "./ScenarioEconomique";

const rendreScenario = (saisie: SaisieEconomique) => renderToStaticMarkup(createElement(ScenarioEconomique, { saisie, modifier: vi.fn() }));

describe("S02 : analyse économique temporaire", () => {
  it("présente les sources non qualifiées ; le bloc de session n'est plus sur la page (ECO-L07)", () => {
    const html = renderToStaticMarkup(createElement(PageAnalyseEconomique));
    expect(html).toContain("Session temporaire");
    // Sections pliables : la rubrique est une section de la page, pliée par défaut.
    const sources = html.match(/<section[^>]*data-studio-analyse-economique-rubriques[^>]*><details[^>]*>/)?.[0];
    expect(sources).toContain('data-etat="non-qualifie"');
    expect(sources).not.toMatch(/\sopen(?:[\s=>])/);
    // ECO-L05 : les rubriques suivent le diagnostic déclaré ; sans déclaration, chacune reste non évaluée avec son motif.
    expect(html).toContain("Aucun indicateur déclaré dans le diagnostic territorial.");
    expect(html).toContain("Programme non rattaché (ECO-L03).");
    expect(html).toContain('data-studio-demande="true" data-etat="sans-scenario"');
    expect(html).not.toContain("data-studio-scenario-economique");
    expect(html).not.toContain('value="MAD"');
  });

  it("sections pliées par défaut ; sur une première étude vide, seule « Étude » est ouverte, sans style bloquant", () => {
    const html = renderToStaticMarkup(createElement(PageAnalyseEconomique));
    const ouvertes = [...html.matchAll(/<details class="as-section-pliee"[^>]*\sopen=""[^>]*><summary>.*?<span class="as-section-titre">([^<]*)<\/span><span class="as-section-ligne"[^>]*>([^<]*)</g)];
    expect(ouvertes.map((m) => [m[1], m[2]])).toEqual([["Étude", "À remplir : question et périmètre"]]);
    expect(html).not.toContain('data-ton="erreur"');
    expect(html).toContain('<span class="as-section-titre">Conventions</span><span class="as-section-ligne" translate="no">Non déclarées : 4 conventions</span>');
  });

  it("le bloc de session reste l'outil des analyses de projet, vide au départ", () => {
    const html = rendreScenario(nouvelleSaisieEconomique());
    expect(html).toMatch(/<fieldset[^>]*data-studio-scenario-economique[^>]*data-etat="vide"/);
    expect(html).toContain('data-studio-scenario-van="">Non évaluée');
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

  // Même cas chiffré que l'ancien bloc : -100 en période 0, 110 en période 1, taux 0 : VAN 10, TRI 10 %.
  const poste = (id: string, categorie: PosteEconomique["categorie"], montant: number, periode: number): PosteEconomique => ({
    id, libelle: `Poste ${id}`, categorie, couverture: { relation: "autonome" }, echeancier: [{ periode, part: 1 }],
    valorisation: { mode: "forfait", montant: { etat: "hypothese", valeur: montant, unite: "XTS", justification: "Test", auteur: "recette" } },
  });
  const scenario: Scenario = {
    id: "A", nom: "A", revision: 1, programme: null, hypotheses: [], postes: [poste("p1", "investissement", 100, 0), poste("p2", "recette", 110, 1)],
    actualisation: { tauxPourcent: 0, justification: "Test", auteur: "recette" },
  };
  const document = (pas: "annee" | null): EtudeEconomique => ({
    format: FORMAT_ETUDE_ECONOMIQUE, question: "-", responsable: "-", perimetre: "-", usage: null, rattachement: { type: "autonome" },
    conventions: { devise: "XTS", dateReference: null, taxes: null, montants: null, definitionSurface: null, pas, horizon: 1 },
    sources: [], scenarios: [scenario],
  });
  const rendreFlux = (pas: "annee" | null, s = scenario) =>
    renderToStaticMarkup(createElement(FluxEtude, { document: { ...document(pas), scenarios: [s] }, scenario: s, changer: vi.fn(), date: "20.12.2026" }));

  it("ECO-L07 : flux enregistrés, VAN et TRI calculés sur les soldes", () => {
    const html = rendreFlux("annee");
    expect(html).toContain('data-etat="evalue"');
    expect(html).toContain('data-studio-flux-van="true" translate="no">10 XTS');
    expect(html).toContain('data-studio-flux-tri="true" translate="no">10 %');
    expect(html).toContain("Pas : année ; Horizon : 1 période ; Période 0 : 20.12.2026 (date de référence)");
  });

  it("ECO-L07 : sans pas, sans taux ou avec un poste manquant, VAN et TRI non évalués avec leur cause", () => {
    expect(rendreFlux(null)).toContain("Déclarez le pas et l’horizon dans Cadrer pour répartir les postes par période.");
    const { actualisation: _a, ...sansTaux } = scenario;
    const html = rendreFlux("annee", sansTaux);
    expect(html).toContain('data-studio-flux-van="true">Non évaluée');
    expect(html).toContain("Déclarez le taux d’actualisation et sa justification.");
    expect(html).toContain('data-studio-flux-tri="true" translate="no">10 %');
    const manquant: Scenario = { ...scenario, postes: [scenario.postes[0]!, { ...scenario.postes[1]!, valorisation: { mode: "forfait", montant: { etat: "manquante", motif: "x" } } }] };
    expect(rendreFlux("annee", manquant)).toContain("Flux incomplets : « Poste p2 » (montant manquant) en période 1");
  });
});
