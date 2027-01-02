import { describe, expect, it } from "vitest";
import {
  controlerDiagnostic, evaluerAgregation, evaluerDemande, IndicateurSchema, type Agregation, type DemandePotentielle, type DiagnosticTerritorial, type Indicateur,
} from "./studio06-diagnostic.js";
import { FORMAT_ETUDE_ECONOMIQUE, lireEtudeEconomique } from "./studio06-etude.js";
import type { ValeurEconomique } from "./studio06-valeur.js";

// Exemple fictif de test : territoires « Zone A » / « Zone B », source d'essai S1. Aucune donnée réelle.
const S1 = { id: "S1", revision: "1" };
const obs = (valeur: number, unite: string): ValeurEconomique => ({ etat: "observee", valeur, unite, source: S1 });
const hyp = (valeur: number, unite: string): ValeurEconomique => ({ etat: "hypothese", valeur, unite, justification: "Test", auteur: "recette" });
const manque: ValeurEconomique = { etat: "manquante", motif: "Pas de source" };
const ind = (id: string, extra: Partial<Indicateur>): Indicateur => ({
  id, definition: "Ménages", territoire: "A", periode: "2024", nature: "effectif", valeur: obs(1200, "ménages"), ...extra,
});
const base = (): DiagnosticTerritorial => ({
  territoires: [
    { id: "A", nom: "Zone A", role: "zone-projet", decoupage: "Saisi" },
    { id: "B", nom: "Zone B", role: "zone-chalandise", decoupage: "Saisi" },
  ],
  indicateurs: [
    ind("mA", {}),
    ind("mB", { territoire: "B", valeur: hyp(800, "ménages") }),
    ind("pA", { definition: "Part des propriétaires", nature: "part", valeur: obs(40, "%"), denominateur: "mA" }),
    ind("pB", { definition: "Part des propriétaires", territoire: "B", nature: "part", valeur: hyp(30, "%"), denominateur: "mB" }),
  ],
  agregations: [
    { id: "somme", nom: "Ménages A+B", methode: "somme", indicateurs: ["mA", "mB"] },
    { id: "pond", nom: "Propriétaires A+B", methode: "moyenne-ponderee", indicateurs: ["pA", "pB"] },
  ],
  demandes: [],
});
const agr = (d: DiagnosticTerritorial, id: string) => evaluerAgregation(d, d.agregations.find((a) => a.id === id)!);
const autre = (methode: Agregation["methode"], indicateurs: string[], extra: Partial<Agregation> = {}): Agregation => ({ id: "x", nom: "x", methode, indicateurs, ...extra });

describe("agrégations territoriales (ECO-L05, ECO-A10, ECO-A11)", () => {
  it("additionne des effectifs disjoints et pondère des parts par leurs dénominateurs", () => {
    const d = base();
    expect(agr(d, "somme")).toEqual({ ok: true, valeur: 2000, unite: "ménages", nature: "effectif", transformation: false });
    expect(agr(d, "pond")).toEqual({ ok: true, valeur: 36, unite: "%", nature: "part", transformation: false });
  });

  it("refuse la moyenne simple, la somme de parts et la part sans dénominateur", () => {
    const d = base();
    expect(evaluerAgregation(d, autre("moyenne-simple", ["pA", "pB"]))).toMatchObject({ ok: false, motif: "moyenne-simple" });
    expect(evaluerAgregation(d, autre("somme", ["pA", "pB"]))).toMatchObject({ ok: false, motif: "somme-de-parts" });
    d.indicateurs[3] = { ...d.indicateurs[3]!, denominateur: undefined };
    expect(agr(d, "pond")).toEqual({ ok: false, motif: "denominateur-absent", detail: ["pB"] });
    expect(evaluerAgregation(base(), autre("moyenne-ponderee", ["mA", "mB"]))).toMatchObject({ ok: false, motif: "ponderation-d-effectifs" });
  });

  it("refuse périodes ou définitions différentes, sauf transformation déclarée", () => {
    const d = base();
    d.indicateurs[0] = { ...d.indicateurs[0]!, periode: "2023" };
    expect(agr(d, "somme")).toEqual({ ok: false, motif: "periodes-differentes", detail: ["2023", "2024"] });
    const t = { enonce: "Projection 2023 vers 2024", justification: "Test", auteur: "recette" };
    expect(evaluerAgregation(d, autre("somme", ["mA", "mB"], { transformation: t }))).toMatchObject({ ok: true, valeur: 2000, transformation: true });
    const e = base();
    e.indicateurs[1] = { ...e.indicateurs[1]!, definition: "Logements" };
    expect(agr(e, "somme")).toMatchObject({ ok: false, motif: "definitions-differentes" });
  });

  it("refuse un dénominateur d'une autre période, sauf transformation déclarée qui est alors signalée (relecture ECO-L05)", () => {
    const d = base();
    d.indicateurs[0] = { ...d.indicateurs[0]!, periode: "2023" };
    expect(agr(d, "pond")).toEqual({ ok: false, motif: "denominateur-incompatible", detail: ["pA", "mA"] });
    const t = { enonce: "Ménages 2023 reportés sur 2024", justification: "Test", auteur: "recette" };
    expect(evaluerAgregation(d, autre("moyenne-ponderee", ["pA", "pB"], { transformation: t })))
      .toEqual({ ok: true, valeur: 36, unite: "%", nature: "part", transformation: true });
  });

  it("refuse des territoires non disjoints, une unité différente ou une valeur manquante", () => {
    const d = base();
    d.territoires[1] = { ...d.territoires[1]!, inclusDans: "A" };
    expect(agr(d, "somme")).toEqual({ ok: false, motif: "territoires-non-disjoints", detail: ["A", "B"] });
    const u = base();
    u.indicateurs[1] = { ...u.indicateurs[1]!, valeur: hyp(800, "personnes") };
    expect(agr(u, "somme")).toMatchObject({ ok: false, motif: "unites-differentes" });
    const m = base();
    m.indicateurs[1] = { ...m.indicateurs[1]!, valeur: manque };
    expect(agr(m, "somme")).toEqual({ ok: false, motif: "valeur-non-evaluee", detail: ["mB"] });
  });
});

describe("demande potentielle (ECO-L05, ECO-A12)", () => {
  const demande = (taux4: ValeurEconomique): DemandePotentielle => ({
    id: "d1", scenario: "A", base: { type: "agregation", id: "somme" },
    etapes: [
      { id: "s", nature: "segment", enonce: "Non propriétaires", taux: hyp(64, "%") },
      { id: "b", nature: "besoin", enonce: "Projet sous 3 ans", taux: hyp(15, "%") },
      { id: "a", nature: "acces", enonce: "Budget compatible", taux: obs(50, "%") },
      { id: "c", nature: "comportement", enonce: "Logement neuf", taux: taux4 },
    ],
  });

  it("enchaîne les étapes nommées depuis une base d'effectif", () => {
    const r = evaluerDemande(base(), demande(hyp(20, "%")));
    expect(r.base).toBe(2000);
    expect(r.etapes.map((e) => e.resultat)).toEqual([1280, 192, 96, 19.2]);
    expect(r.resultat).toBeCloseTo(19.2);
    expect(r.motif).toBeNull();
  });

  it("laisse la demande non évaluée dès qu'une étape n'a pas de taux", () => {
    const r = evaluerDemande(base(), demande(manque));
    expect(r.resultat).toBeNull();
    expect(r.motif).toEqual({ code: "etape-sans-taux", detail: "c" });
    expect(r.etapes[3]).toEqual({ id: "c", taux: null, resultat: null, origine: "manquante" });
    expect(evaluerDemande(base(), demande(hyp(20, "ménages"))).motif).toEqual({ code: "taux-invalide", detail: "c" });
  });

  it("refuse une base qui n'est pas un effectif", () => {
    const r = evaluerDemande(base(), { ...demande(hyp(20, "%")), base: { type: "indicateur", id: "pA" } });
    expect(r).toMatchObject({ resultat: null, motif: { code: "base-non-effectif", detail: "pA" } });
  });
});

describe("contrôle et lecture du diagnostic", () => {
  it("signale renvois inconnus, doublons et sources absentes de l'étude", () => {
    const d = base();
    d.indicateurs.push(ind("mA", { territoire: "Z", denominateur: "?" }));
    d.demandes.push({ id: "d1", scenario: "Q", base: { type: "agregation", id: "?" }, etapes: [] });
    expect(controlerDiagnostic(d, ["A"], [])).toEqual([
      { code: "indicateur-en-double", id: "mA" },
      { code: "source-inconnue", id: "mA", reference: "S1" },
      { code: "source-inconnue", id: "pA", reference: "S1" },
      { code: "territoire-inconnu", id: "mA", reference: "Z" },
      { code: "denominateur-inconnu", id: "mA", reference: "?" },
      { code: "source-inconnue", id: "mA", reference: "S1" },
      { code: "scenario-inconnu", id: "d1", reference: "Q" },
      { code: "base-inconnue", id: "d1", reference: "?" },
    ]);
    expect(controlerDiagnostic(base(), ["A"], ["S1"])).toEqual([]);
  });

  it("est un champ facultatif de l'étude, lu strictement", () => {
    const etude = {
      format: FORMAT_ETUDE_ECONOMIQUE, question: "Q", responsable: "r", perimetre: "P", usage: null, rattachement: { type: "autonome" },
      conventions: { devise: null, dateReference: null, taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null },
      sources: [S1], scenarios: [],
    };
    expect(lireEtudeEconomique(etude).ok).toBe(true);
    expect(lireEtudeEconomique({ ...etude, diagnostic: base() }).ok).toBe(true);
    expect(lireEtudeEconomique({ ...etude, diagnostic: { ...base(), inconnu: 1 } }).ok).toBe(false);
  });
});

describe("STU-369, origine GeoData d'un indicateur", () => {
  const geodata = { couche: "c1", indicateur: "i1", code: "01", lu: "2026-12-25" };
  const base = { id: "i", definition: "Test", territoire: "A", periode: "2024", nature: "effectif" };
  it("n'accompagne qu'une valeur observée, qui cite sa source ; sans elle, l'indicateur se lit comme avant", () => {
    expect(IndicateurSchema.safeParse({ ...base, valeur: obs(1, "u") }).success).toBe(true);
    expect(IndicateurSchema.safeParse({ ...base, valeur: obs(1, "u"), geodata }).success).toBe(true);
    expect(IndicateurSchema.safeParse({ ...base, valeur: hyp(1, "u"), geodata }).success).toBe(false);
    expect(IndicateurSchema.safeParse({ ...base, valeur: manque, geodata }).success).toBe(false);
    expect(IndicateurSchema.safeParse({ ...base, valeur: obs(1, "u"), geodata: { ...geodata, lu: "hier" } }).success).toBe(false);
  });
});
