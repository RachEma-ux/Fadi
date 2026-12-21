import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DiagnosticTerritorial, ScenarioEconomique, ValeurEconomique } from "@parcours/domain-model";
import { documentDeSaisie, nouvelleSaisieCadre } from "./cadre-etude";
import { DemandeEtude } from "./DemandeEtude";
import {
  agregationDeSaisie, agregationVide, basesPossibles, etapeDeSaisie, etapeVide, indicateurDeSaisie, indicateurVide, rubriquesDiagnostic,
  sansDemandesOrphelines, sansElement, territoireDeSaisie, territoireVide,
} from "./diagnostic";
import { DiagnosticEtude } from "./DiagnosticEtude";
import { rubriquesEtude } from "./DonneesEtude";
import { sourcesOrphelines } from "./estimation";

// Exemple fictif de la maquette ECO-L05 : Zone A / Zone B, source d'essai S1. Aucune donnée réelle.
const S1 = { id: "S1", revision: "e1", titre: "Source S1" };
const obs = (valeur: number, unite: string): ValeurEconomique => ({ etat: "observee", valeur, unite, source: { id: "S1", revision: "e1" } });
const hyp = (valeur: number, unite: string): ValeurEconomique => ({ etat: "hypothese", valeur, unite, justification: "Recette", auteur: "r" });
const scenario: ScenarioEconomique = { id: "A", nom: "Base", revision: 1, programme: null, postes: [], hypotheses: [] };
function exemple(periodeA = "2024"): DiagnosticTerritorial {
  return {
    territoires: [
      { id: "t1", nom: "Zone A", role: "zone-projet", decoupage: "Saisi par l’utilisateur" },
      { id: "t2", nom: "Zone B", role: "zone-chalandise", decoupage: "Saisi par l’utilisateur" },
    ],
    indicateurs: [
      { id: "i1", definition: "Ménages", territoire: "t1", periode: periodeA, nature: "effectif", valeur: obs(1200, "ménages") },
      { id: "i2", definition: "Ménages", territoire: "t2", periode: "2024", nature: "effectif", valeur: hyp(800, "ménages") },
      { id: "i3", definition: "Part des ménages propriétaires", territoire: "t1", periode: "2024", nature: "part", valeur: obs(40, "%"), denominateur: "i1" },
      { id: "i4", definition: "Part des ménages propriétaires", territoire: "t2", periode: "2024", nature: "part", valeur: hyp(30, "%"), denominateur: "i2" },
    ],
    agregations: [
      { id: "a1", nom: "Ménages, zones A et B", methode: "somme", indicateurs: ["i1", "i2"] },
      { id: "a2", nom: "Propriétaires, zones A et B", methode: periodeA === "2024" ? "moyenne-ponderee" : "moyenne-simple", indicateurs: ["i3", "i4"] },
    ],
    demandes: [{
      id: "d1", scenario: "A", base: { type: "agregation", id: "a1" },
      etapes: [
        { id: "e1", nature: "segment", enonce: "Ménages non propriétaires", taux: hyp(64, "%") },
        { id: "e2", nature: "besoin", enonce: "Projet de logement sous 3 ans", taux: hyp(15, "%") },
        { id: "e3", nature: "acces", enonce: "Budget compatible", taux: obs(50, "%") },
        { id: "e4", nature: "comportement", enonce: "Choix d’un logement neuf", taux: hyp(20, "%") },
      ],
    }],
  };
}
const rendu = (d: DiagnosticTerritorial) => renderToStaticMarkup(createElement(DiagnosticEtude, { diagnostic: d, modifier: vi.fn(), sources: [S1] }));
const demande = (d: DiagnosticTerritorial) =>
  renderToStaticMarkup(createElement(DemandeEtude, { diagnostic: d, modifier: vi.fn(), scenarios: [scenario], sources: [S1] }));
const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("diagnostic territorial, saisie (ECO-L05)", () => {
  it("lit territoires, indicateurs, agrégations et étapes, sans rien proposer", () => {
    const d = exemple();
    expect(territoireDeSaisie(territoireVide(), d)).toEqual({ ok: false, motif: "Donnez un nom au territoire et décrivez son découpage." });
    expect(territoireDeSaisie({ ...territoireVide(), nom: "Zone C", decoupage: "Saisi", inclusDans: "t1" }, d))
      .toEqual({ ok: true, valeur: { id: "t3", nom: "Zone C", role: "zone-projet", decoupage: "Saisi", inclusDans: "t1" } });
    const part = { ...indicateurVide(), definition: "Part", territoire: "t1", periode: "2024", nature: "part" as const,
      valeur: { etat: "hypothese" as const, valeur: "10", unite: "%", justification: "Recette", source: "", motif: "" } };
    expect(indicateurDeSaisie({ ...part, denominateur: "i2" }, d, [S1])).toEqual({ ok: false, motif: "Le dénominateur est un effectif du même territoire." });
    expect(indicateurDeSaisie({ ...part, denominateur: "i1" }, d, [S1])).toMatchObject({ ok: true, valeur: { id: "i5", denominateur: "i1" } });
    expect(agregationDeSaisie({ ...agregationVide(), nom: "x", indicateurs: ["i1"] }, d)).toMatchObject({ ok: false });
    expect(agregationDeSaisie({ ...agregationVide(), nom: "x", indicateurs: ["i1", "i2"], enonce: "Projection" }, d))
      .toEqual({ ok: false, motif: "Une transformation déclarée porte son énoncé et sa justification." });
    const etape = { ...etapeVide(), enonce: "Segment", taux: { ...etapeVide().taux, valeur: "64", justification: "Recette" } };
    expect(etapeDeSaisie(etape, [], [S1])).toMatchObject({ ok: true, valeur: { id: "e1", taux: { valeur: 64, unite: "%" } } });
  });

  it("refuse de retirer un élément auquel un autre renvoie ; une demande suit son scénario", () => {
    const d = exemple();
    expect(sansElement(d, "territoire", "t1", "Zone A")).toEqual({ ok: false, motif: "« Zone A » est utilisé ailleurs dans le diagnostic : retirez d’abord ce qui y renvoie." });
    expect(sansElement(d, "agregation", "a2", "x")).toMatchObject({ ok: true, valeur: { agregations: [{ id: "a1" }] } });
    expect(sansDemandesOrphelines(d, []).demandes).toEqual([]);
    expect(sansDemandesOrphelines(d, [scenario])).toBe(d);
    expect(basesPossibles(d).map((b) => b.cle)).toEqual(["indicateur:i1", "indicateur:i2", "agregation:a1"]);
  });

  it("écrit le diagnostic dans le document et repère une source retirée", () => {
    const saisie = { ...nouvelleSaisieCadre(), question: "Q", perimetre: "P" };
    const doc = documentDeSaisie(saisie, "fr", [S1], [scenario], [], exemple());
    expect(doc.ok && doc.etude.diagnostic?.indicateurs).toHaveLength(4);
    const vide = documentDeSaisie(saisie, "fr", [], [], [], { territoires: [], indicateurs: [], agregations: [], demandes: [] });
    expect(vide.ok && "diagnostic" in vide.etude).toBe(false);
    expect(doc.ok && sourcesOrphelines({ ...doc.etude, sources: [] })).toEqual(["S1"]);
  });
});

describe("diagnostic territorial, affichage (maquette ECO-L05)", () => {
  it("état diagnostic : territoires, indicateurs avec statut et dénominateur, agrégations évaluées", () => {
    const t = texte(rendu(exemple()));
    expect(t).toContain("Zone du projet");
    expect(t).toContain("Observée (Source S1)");
    expect(t).toContain("Hypothèse justifiée");
    expect(t).toContain("Ménages, Zone A, 2024");
    expect(t).toMatch(/2\s000 ménages/);
    expect(t).toMatch(/36 %/);
    expect(t).toContain("Calculée sur les valeurs déclarées");
    expect(t).not.toContain("refusée");
    expect(t).not.toContain("avec transformation déclarée");
  });

  it("signale une valeur agrégée sous transformation déclarée (relecture ECO-L05)", () => {
    const d = exemple("2023");
    d.agregations = [{ id: "a3", nom: "Ménages projetés", methode: "somme", indicateurs: ["i1", "i2"],
      transformation: { enonce: "Projection 2023 vers 2024", justification: "Recette", auteur: "r" } }];
    const html = rendu(d);
    expect(html).toContain('data-studio-agregation-transformee="true">avec transformation déclarée</span>');
  });

  it("état refus : périodes différentes et moyenne simple, chacune non évaluée avec son motif", () => {
    const html = rendu(exemple("2023"));
    expect(html).toContain('data-studio-agregation="a1" data-etat="refusee"');
    expect(html).toContain("Agrégation refusée : les indicateurs ne portent pas sur la même période.");
    expect(html).toContain("Agrégation refusée : une moyenne simple de parts n’est pas admise.");
    expect(html.match(/role="alert"/g)).toHaveLength(2);
  });

  it("état demande : chaîne nommée, libellé fixe, demande évaluée", () => {
    const html = demande(exemple());
    expect(html).toContain('data-studio-demande="true" data-etat="evaluee"');
    expect(html).toContain("Demande potentielle (scénario), pas une prévision de ventes");
    expect(texte(html)).toMatch(/Ménages non propriétaires Taux retenu 64\s%/);
    expect(texte(html)).toMatch(/19,2 ménages/);
  });

  it("état incomplet : étape sans taux, la chaîne s'arrête et la demande reste non évaluée", () => {
    const d = exemple();
    d.demandes[0]!.etapes[3] = { ...d.demandes[0]!.etapes[3]!, taux: { etat: "manquante", motif: "Pas d’étude" } };
    const html = demande(d);
    expect(html).toContain('data-etat="non-evaluee"');
    expect(html).toContain("Étape « Choix d’un logement neuf » sans taux : la chaîne s’arrête, la demande reste non évaluée.");
    expect(texte(html)).toContain("Manquante");
  });

  it("sans base déclarée, la chaîne attend le diagnostic ; les rubriques suivent l'état réel", () => {
    const vide: DiagnosticTerritorial = { territoires: [], indicateurs: [], agregations: [], demandes: [] };
    expect(demande(vide)).toContain("Déclarez un effectif ou une agrégation d’effectifs");
    expect(rubriquesDiagnostic(vide, 0)).toEqual({ demographie: null, demande: null });
    expect(rubriquesEtude(exemple()).map((r) => r.declaree)).toEqual([
      "4 indicateurs déclarés dans le diagnostic territorial", "Demande potentielle évaluée pour 1 scénario", null, null,
    ]);
  });
});
