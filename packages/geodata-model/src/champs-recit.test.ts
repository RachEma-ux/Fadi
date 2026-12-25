import { describe, expect, it } from "vitest";
import type { ResultatAnalytique } from "./analytique-environnement.js";
import {
  animationSerie, capacitesRendu, echantillonnerCoucheScalaire, echantillonnerCoucheVectorielle, evaluerRecit, niveauMinimal, niveauScientifique,
  validerCoucheChamp, type CoucheChampScalaire, type CoucheChampVectoriel, type RecitAnalytique,
} from "./champs-recit.js";

// Valeurs synthétiques de test (aucune donnée réelle) : grille 2 × 2 au pas 1.
const grille = (values: (number | null)[]) => ({ width: 2, height: 2, x0: 0, y0: 0, dx: 1, dy: 1, values });
const resultat = (x: Partial<ResultatAnalytique> = {}): ResultatAnalytique => ({
  id: "R", revision: "1", unit: "K", nature: "modelled", value: null,
  inputs: [{ datasetId: "S", versionId: "V1", artifactId: "A", rightsDecisionIds: ["D"] }], methodologyRef: "M", qualityReportId: "Q", ...x,
});
const scalaire = (x: Partial<CoucheChampScalaire> = {}): CoucheChampScalaire => ({
  sorte: "scalaire", id: "C", revision: "3", repere: { crs: "EPSG:2056", axes: "x-est_y-nord" }, unite: "K", resultat: resultat(),
  pas: [{ instant: "2026-06-21T10:00:00Z", grille: grille([0, 10, 20, 30]) }, { instant: "2026-06-21T12:00:00Z", grille: grille([10, 20, 30, 40]) }], ...x,
});
const vent = (x: Partial<CoucheChampVectoriel> = {}): CoucheChampVectoriel => ({
  sorte: "vectoriel", id: "W", revision: "1", repere: { crs: "EPSG:2056", axes: "x-est_y-nord" }, unite: "m/s", cadre: "east_north",
  resultat: resultat({ id: "RW", unit: "m/s", nature: "observed" }),
  pas: [{ instant: "2026-06-21T10:00:00Z", u: grille([3, 3, 3, 3]), v: grille([4, 4, 4, 4]) }, { instant: "2026-06-21T11:00:00Z", u: grille([0, 0, 0, 0]), v: grille([0, 0, 0, 0]) }], ...x,
});

describe("SU-6 — niveau scientifique E0–E3", () => {
  it("se déduit de la nature et de la preuve, jamais d'une déclaration", () => {
    expect(niveauScientifique(resultat({ nature: "observed" }))).toBe("E3");
    expect(niveauScientifique(resultat({ nature: "official" }))).toBe("E3");
    expect(niveauScientifique(resultat({ nature: "modelled" }))).toBe("E2");
    expect(niveauScientifique(resultat({ nature: "estimated" }))).toBe("E1");
    expect(niveauScientifique(resultat({ nature: "derived" }))).toBe("E1");
    expect(niveauScientifique(resultat({ nature: "scenario" }))).toBe("E0");
    // Preuve incomplète (droits absents) : E0 même pour une observation.
    expect(niveauScientifique(resultat({ nature: "observed", inputs: [{ datasetId: "S", versionId: "V1", artifactId: "A", rightsDecisionIds: [] }] }))).toBe("E0");
  });
  it("le plus faible l'emporte ; E0 ne montre ni valeur ni légende chiffrée", () => {
    expect(niveauMinimal(["E3", "E1", "E2"])).toBe("E1");
    expect(niveauMinimal([])).toBe("E0");
    expect(capacitesRendu("E0")).toEqual({ valeurs: false, legendeChiffree: false, animation: false, mention: "illustratif" });
    expect(capacitesRendu("E1").animation).toBe(false);
    // E57 : la règle des séries, à côté de la première. Seule une ESTIMATION datée s'ajoute ; ni dérivé, ni scénario, ni pas unique.
    expect(animationSerie("E1", "estimated", 12)).toBe(true);
    expect(animationSerie("E1", "estimated", 1)).toBe(false);
    expect(animationSerie("E1", "derived", 12)).toBe(false);
    expect(animationSerie("E0", "estimated", 12)).toBe(false);
    expect(animationSerie("E0", "scenario", 12)).toBe(false);
    expect(animationSerie("E2", "modelled", 2)).toBe(true);
    expect(animationSerie("E2", "modelled", 1)).toBe(false);
    expect(animationSerie("E3", "observed", 2)).toBe(true);
    expect(capacitesRendu("E2").animation).toBe(true);
  });
});

describe("SU-6 — couches de champs versionnées", () => {
  it("couche recevable ; motifs nommés pour repère, unité, preuve, ordre et grille", () => {
    expect(validerCoucheChamp(scalaire())).toEqual([]);
    expect(validerCoucheChamp(vent())).toEqual([]);
    expect(validerCoucheChamp(scalaire({ repere: { crs: "", axes: "x-est_y-nord" } }))).toContain("repere");
    expect(validerCoucheChamp(scalaire({ unite: "°C" }))).toContain("unite");
    expect(validerCoucheChamp(scalaire({ resultat: resultat({ methodologyRef: "" }) }))).toContain("preuve");
    expect(validerCoucheChamp(scalaire({ pas: [...scalaire().pas].reverse() }))).toContain("ordre");
    expect(validerCoucheChamp(scalaire({ pas: [{ instant: "21/06/2026", grille: grille([0, 0, 0, 0]) }] }))).toContain("instant");
    expect(validerCoucheChamp(scalaire({ pas: [scalaire().pas[0]!, { instant: "2026-06-21T12:00:00Z", grille: { ...grille([0, 0, 0, 0]), x0: 5 } }] }))).toContain("grille");
    expect(validerCoucheChamp(scalaire({ pas: [] }))).toContain("pas");
    // Date inexistante : refusée, jamais reportée au 2 mars.
    expect(validerCoucheChamp(scalaire({ pas: [{ instant: "2026-02-30T10:00:00Z", grille: grille([0, 0, 0, 0]) }] }))).toContain("instant");
    expect(validerCoucheChamp(scalaire({ pas: [{ instant: "2026-06-21T24:00:00Z", grille: grille([0, 0, 0, 0]) }] }))).toContain("instant");
    expect(validerCoucheChamp(scalaire({ pas: [{ instant: "2028-02-29T10:00:00+01:00", grille: grille([0, 0, 0, 0]) }] }))).toEqual([]);
  });
  it("interpolation spatiale et temporelle, sans extrapolation", () => {
    const c = scalaire();
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T10:00:00Z")).toBe(15);
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T11:00:00Z")).toBe(20);
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T12:00:00Z")).toBe(25);
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T09:59:00Z")).toBeNull();
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T12:01:00Z")).toBeNull();
    expect(echantillonnerCoucheScalaire(c, 3, 0.5, "2026-06-21T11:00:00Z")).toBeNull();
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-02-30T11:00:00Z")).toBeNull();
    // Deux pas de grilles différentes : aucune interpolation entre eux.
    const decalee = scalaire({ pas: [c.pas[0]!, { instant: "2026-06-21T12:00:00Z", grille: { ...grille([10, 20, 30, 40]), x0: 0.5 } }] });
    expect(echantillonnerCoucheScalaire(decalee, 0.6, 0.5, "2026-06-21T11:00:00Z")).toBeNull();
  });
  it("valeur absente : non évaluée (null), jamais zéro, y compris à un seul des deux instants", () => {
    const c = scalaire({ pas: [scalaire().pas[0]!, { instant: "2026-06-21T12:00:00Z", grille: grille([null, 20, 30, 40]) }] });
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T11:00:00Z")).toBeNull();
    expect(echantillonnerCoucheScalaire(c, 0.5, 0.5, "2026-06-21T10:00:00Z")).toBe(15);
  });
  it("vent : composantes interpolées, vitesse recalculée ; couche invalide refusée", () => {
    expect(echantillonnerCoucheVectorielle(vent(), 0.5, 0.5, "2026-06-21T10:00:00Z")).toEqual({ u: 3, v: 4, vitesse: 5 });
    expect(echantillonnerCoucheVectorielle(vent(), 0.5, 0.5, "2026-06-21T10:30:00Z")).toEqual({ u: 1.5, v: 2, vitesse: 2.5 });
    expect(echantillonnerCoucheVectorielle(vent({ resultat: resultat({ unit: "km/h" }) }), 0.5, 0.5, "2026-06-21T10:00:00Z")).toBeNull();
  });
});

describe("SU-6 — récit analytique", () => {
  const recit = (x: Partial<RecitAnalytique> = {}): RecitAnalytique => ({
    id: "N", revision: "1", titre: "Ensoleillement et vent",
    etapes: [
      { id: "e1", titre: "Températures", texte: "Lecture du champ modélisé.", references: [{ sorte: "champ", id: "C", revision: "3" }], instant: "2026-06-21T11:00:00Z" },
      { id: "e2", titre: "Vent", texte: "Vent observé.", references: [{ sorte: "champ", id: "W", revision: "1" }, { sorte: "resultat", id: "R", revision: "1" }] },
    ], ...x,
  });
  const dispo = { champs: [scalaire(), vent()], resultats: [resultat()] };

  it("chaque étape porte le niveau de sa référence la plus faible", () => {
    const e = evaluerRecit(recit(), dispo);
    expect(e.motifs).toEqual([]);
    expect(e.etapes.map((x) => [x.id, x.niveau, x.mention])).toEqual([["e1", "E2", "modelise"], ["e2", "E2", "modelise"]]);
    expect(e.niveau).toBe("E2");
  });
  it("référence inconnue ou révision périmée : signalée et ramenée à E0, jamais corrigée", () => {
    const e = evaluerRecit(recit({ etapes: [
      { id: "e1", titre: "A", texte: "", references: [{ sorte: "champ", id: "C", revision: "2" }] },
      { id: "e2", titre: "B", texte: "", references: [{ sorte: "resultat", id: "absent", revision: "1" }] },
    ] }), dispo);
    expect(e.etapes.map((x) => x.niveau)).toEqual(["E0", "E0"]);
    expect(e.motifs).toEqual(expect.arrayContaining(["revision-perimee", "reference-inconnue"]));
    expect(e.etapes[0]!.mention).toBe("illustratif");
  });
  it("identité, étapes en double, vue et instant contrôlés", () => {
    const e = evaluerRecit(recit({ titre: "", etapes: [
      { id: "e1", titre: "A", texte: "", references: [{ sorte: "resultat", id: "R", revision: "1" }], vue: { centre: [200, 0], zoom: 3 } },
      { id: "e1", titre: "B", texte: "", references: [{ sorte: "resultat", id: "R", revision: "1" }], instant: "hier" },
    ] }), dispo);
    expect(e.motifs).toEqual(expect.arrayContaining(["identite", "vue", "etape", "instant"]));
    expect(evaluerRecit(recit({ etapes: [] }), dispo).motifs).toContain("etapes");
  });
});

describe("SU-6 — régressions de couverture et de validité", () => {
  const observe = scalaire({ resultat: resultat({ nature: "observed" }) });
  const recit: RecitAnalytique = {
    id: "R", revision: "1", titre: "Observation",
    etapes: [{
      id: "e", titre: "Température", texte: "", instant: "2026-06-21T10:00:00Z",
      references: [{ sorte: "champ", id: observe.id, revision: observe.revision }],
    }],
  };
  const disponibles = { champs: [observe], resultats: [] };

  it("ramène E3 à E0 avec le motif instant hors couverture, sans extrapoler", () => {
    const etape = recit.etapes[0]!;
    expect(evaluerRecit(recit, disponibles).niveau).toBe("E3");
    for (const instant of ["2026-06-21T09:59:00Z", "2026-06-21T12:01:00Z"]) {
      const e = evaluerRecit({ ...recit, etapes: [{ ...etape, instant }] }, disponibles);
      expect(e).toMatchObject({ niveau: "E0", motifs: ["instant"], etapes: [{ niveau: "E0", mention: "illustratif", motifs: ["instant"] }] });
      expect(echantillonnerCoucheScalaire(observe, 0.5, 0.5, instant)).toBeNull();
    }
  });

  it("ramène à E0 un récit dont l'identité racine est invalide malgré une référence E3", () => {
    for (const identite of [{ id: "" }, { revision: " " }, { titre: "" }]) {
      expect(evaluerRecit({ ...recit, ...identite }, disponibles)).toMatchObject({
        niveau: "E0", motifs: ["identite"], etapes: [{ niveau: "E0", mention: "illustratif" }],
      });
    }
  });

  it("refuse une géométrie de grille variable en appel direct, scalaire et vectoriel, même à un pas exact", () => {
    const pasScalaire = observe.pas[1]!;
    const scalaireInvalide = { ...observe, pas: [observe.pas[0]!, { ...pasScalaire, grille: { ...pasScalaire.grille, dx: 2 } }] };
    const serieVent = vent();
    const pasVent = serieVent.pas[1]!;
    const ventInvalide = { ...serieVent, pas: [serieVent.pas[0]!, { ...pasVent, v: { ...pasVent.v, dx: 2 } }] };
    const instant = "2026-06-21T10:00:00Z";
    expect(validerCoucheChamp(scalaireInvalide)).toContain("grille");
    expect(validerCoucheChamp(ventInvalide)).toContain("grille");
    expect(echantillonnerCoucheScalaire(scalaireInvalide, 0.5, 0.5, instant)).toBeNull();
    expect(echantillonnerCoucheVectorielle(ventInvalide, 0.5, 0.5, instant)).toBeNull();
    expect(echantillonnerCoucheScalaire(observe, 0.5, 0.5, instant)).toBe(15);
    expect(echantillonnerCoucheVectorielle(serieVent, 0.5, 0.5, instant)).toEqual({ u: 3, v: 4, vitesse: 5 });
  });
});
