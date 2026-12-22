import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { valoriserScenario, FORMAT_ETUDE_ECONOMIQUE, type ScenarioEconomique } from "@parcours/domain-model";
import type { SourceVue } from "./donnees-etude";
import { EstimationEtude } from "./EstimationEtude";
import { indisponiblesDe, requalifierDiagnostic, requalifierScenarios, SourcesIndisponibles } from "./requalification";

// Valeurs artificielles de test (devise ISO de test XTS) : aucune n'est un prix réel.
const source = (id: string, disponible: boolean): SourceVue => ({
  id, revision: "r-" + id, titre: "Source " + id, fournisseur: null, version: null, periode: null, licence: null, attribution: null,
  droits: null, disponible, motif: disponible ? null : "version_retiree", usage: null,
});
const scenario: ScenarioEconomique = {
  id: "A", nom: "A", revision: 1, programme: null, hypotheses: [],
  postes: [{
    id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" },
    valorisation: {
      mode: "unitaire",
      quantite: { etat: "hypothese", valeur: 2, unite: "u", justification: "Test", auteur: "r" },
      prixUnitaire: { etat: "observee", valeur: 3, unite: "XTS/u", source: { id: "s1", revision: "r-s1" } },
    },
  }],
};

describe("requalification des usages après révocation d'une source (revue D #881)", () => {
  it("une observation sur une source indisponible n'est plus chiffrée ; le document saisi reste intact", () => {
    const ind = indisponiblesDe([source("s1", false), source("s2", true)]);
    expect([...ind.keys()]).toEqual(["s1"]);
    const [requalifie] = requalifierScenarios([scenario], ind);
    const etude = {
      format: FORMAT_ETUDE_ECONOMIQUE, question: "-", responsable: "-", perimetre: "-", usage: null, rattachement: { type: "autonome" as const },
      conventions: { devise: "XTS", dateReference: null, taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null },
      sources: [], scenarios: [requalifie!],
    };
    expect(valoriserScenario(etude, "A")!.couverture).toEqual({ valorises: 0, comptes: 1, part: 0 });
    expect(scenario.postes[0]!.valorisation).toMatchObject({ prixUnitaire: { etat: "observee" } });
    expect(requalifierScenarios([scenario], indisponiblesDe([source("s1", true)]))[0]).toEqual(scenario);
  });

  it("requalifie les indicateurs et les taux de demande du diagnostic", () => {
    const obs = { etat: "observee" as const, valeur: 10, unite: "u", source: { id: "s1", revision: "r-s1" } };
    const d = requalifierDiagnostic({
      territoires: [], agregations: [],
      indicateurs: [{ id: "i", definition: "D", territoire: "T", periode: "2026", nature: "effectif", valeur: obs }],
      demandes: [{ id: "d", scenario: "A", base: { type: "indicateur", id: "i" }, etapes: [{ id: "e", nature: "segment", enonce: "E", taux: obs }] }],
    }, indisponiblesDe([source("s1", false)]));
    expect(d.indicateurs[0]!.valeur.etat).toBe("non-accessible");
    expect(d.demandes[0]!.etapes[0]!.taux.etat).toBe("non-accessible");
  });

  it("l'estimation signale la source indisponible et n'additionne pas le poste", () => {
    const html = renderToStaticMarkup(createElement(SourcesIndisponibles.Provider, { value: indisponiblesDe([source("s1", false)]) },
      createElement(EstimationEtude, { pas: null, horizon: null, date: null, devise: "XTS", sources: [], enregistres: [], modifier: vi.fn(), scenarios: [scenario] })));
    expect(html).toContain("data-studio-source-indisponible");
    expect(html).toContain('data-studio-poste="p1" data-etat="non-evalue"');
  });
});
