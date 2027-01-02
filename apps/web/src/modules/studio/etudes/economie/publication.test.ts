import { describe, expect, it } from "vitest";
import {
  cleComparaison, comparaisonsPossibles, corpsPublication, dateDuJour, lireDetail, lireProjet, lirePublications, lireTransmissions, nomsScenarios,
  apresPublication, champRedaction, redactionDe, redactionEnAttente, redactionPubliee, sourcesRefusees, usageRefuseDepuisPublication,
} from "./publication";

const S = [{ id: "A", nom: "Programme A" }, { id: "B", nom: "Programme B" }, { id: "C", nom: "Programme C" }];

describe("L08c : logique de l'onglet Publier", () => {
  it("écrit la date du jour en heure suisse au format de la langue", () => {
    expect(dateDuJour("2026-12-21T23:30:00Z", "fr")).toBe("22.12.2026");
    expect(dateDuJour("2026-12-21T09:00:00Z", "en")).toBe("21/12/2026");
    expect(dateDuJour("pas une date", "fr")).toBe("pas une date");
  });

  it("la réponse d'une publication ne touche que les textes envoyés, sur leur étude", () => {
    const envoyee = { ...redactionDe(null, "1", 1), conclusion: "Provisoire" };
    expect(apresPublication(envoyee, envoyee)).toEqual(redactionPubliee(envoyee));
    // Nouvelle révision enregistrée pendant la réponse, mêmes textes : publiés aussi.
    expect(redactionEnAttente(apresPublication({ ...envoyee, revision: 2 }, envoyee))).toBe(false);
    const reecrite = { ...envoyee, conclusion: "Réécrite" };
    expect(apresPublication(reecrite, envoyee)).toBe(reecrite);
    const autre = { ...envoyee, etude: "2" };
    expect(apresPublication(autre, envoyee)).toBe(autre);
    expect(apresPublication(null, envoyee)).toBeNull();
  });

  it("ramène à la conclusion, ou à la première limite écrite quand la conclusion est vide", () => {
    const vide = redactionDe(null, "1", 1);
    expect(champRedaction({ ...vide, conclusion: "x", limites: ["y"] })).toBe("[data-studio-publier-redaction]");
    expect(champRedaction({ ...vide, limites: ["", " ", "Hors foncier"] })).toBe('[data-studio-publier-limite="2"]');
    expect(champRedaction(vide)).toBe("[data-studio-publier-redaction]");
  });

  it("garde une conclusion ou une limite écrite jusqu'à sa publication", () => {
    const vide = redactionDe(null, "1", 1);
    expect([redactionEnAttente(null), redactionEnAttente(vide), redactionEnAttente({ ...vide, limites: ["  "] })]).toEqual([false, false, false]);
    const ecrite = { ...vide, conclusion: "À confirmer" };
    expect(redactionEnAttente(ecrite)).toBe(true);
    expect(redactionEnAttente({ ...vide, limites: ["", "Hors foncier"] })).toBe(true);
    expect(redactionDe(ecrite, "1", 2)).toEqual({ ...ecrite, revision: 2 });
    expect(redactionDe(ecrite, "2", 1)).toEqual({ ...vide, etude: "2" });
    const publiee = redactionPubliee(ecrite);
    expect(redactionEnAttente(publiee)).toBe(false);
    expect(redactionDe(publiee, "1", 1)).toEqual(publiee);
    expect(redactionDe(publiee, "1", 2)).toEqual({ ...vide, revision: 2 });
    expect(redactionEnAttente({ ...publiee, conclusion: "Confirmé" })).toBe(true);
  });

  it("relit le projet de rattachement et refuse une forme incomplète", () => {
    expect(lireProjet({ id: "p1", code: "PRJ-01", nom: "Résidence" })).toEqual({ id: "p1", code: "PRJ-01", nom: "Résidence" });
    expect(lireProjet({ id: "p1", code: "PRJ-01" })).toBeNull();
    expect(lireProjet(null)).toBeNull();
  });

  it("relit les publications et leur situation, en écartant les entrées invalides", () => {
    expect(lirePublications({ publications: [
      { id: "2", revision: 3, publieLe: "2026-12-21T09:00:00Z", situation: { etat: "a-jour" } },
      { id: "1", revision: 1, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "revision-posterieure", scenariosModifies: ["B"], scenariosRetires: [] } },
      { id: "0", revision: 0, publieLe: "x" },
      { id: "9", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "inconnu" } },
      { id: "8", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "non-evaluee", motif: "publication-illisible" }, refus: "rapport-illisible" },
      { id: "7", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: null, refus: "autre" },
    ] })).toEqual([
      { id: "2", revision: 3, publieLe: "2026-12-21T09:00:00Z", situation: { etat: "a-jour" }, refus: null },
      { id: "1", revision: 1, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "revision-posterieure", scenariosModifies: ["B"], scenariosRetires: [] }, refus: null },
      { id: "9", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "non-evaluee", motif: null }, refus: null },
      { id: "8", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "non-evaluee", motif: "publication-illisible" }, refus: "rapport-illisible" },
      { id: "7", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "non-evaluee", motif: null }, refus: null },
    ]);
    expect(lirePublications(null)).toEqual([]);
  });

  it("ne garde du détail que la révision, la date, la conclusion et la situation", () => {
    const brut = { id: "4", publieLe: "2026-12-21T09:00:00Z", situation: { etat: "a-jour" },
      publication: { etudeRevision: 2, rapport: { question: "Q", conclusion: "Conclusion", totaux: { montant: 1 } } } };
    expect(lireDetail(brut)).toEqual({ id: "4", revision: 2, publieLe: "2026-12-21T09:00:00Z", conclusion: "Conclusion", situation: { etat: "a-jour" }, suspendue: false, sources: [] });
    // Revue D #881 : source retirée, références seules ; la publication reste lisible, suspendue, sans conclusion.
    const suspendue = lireDetail({ ...brut, publication: { etudeRevision: 2 }, usage: { etat: "suspendu", motif: "source_indisponible", sources: ["v"] } });
    expect(suspendue).toMatchObject({ revision: 2, conclusion: null, suspendue: true });
    expect(lireDetail({ ...brut, publication: { etudeRevision: 2 } })).toBeNull();
    expect(lireDetail({ ...brut, publication: { etudeRevision: 2, rapport: { conclusion: "" } } })?.conclusion).toBeNull();
    expect(lireDetail({ ...brut, publication: { rapport: {} } })).toBeNull();
  });

  it("lit les sources du détail telles que le serveur les relit, en écartant une entrée illisible (ECO-A17)", () => {
    const brut = { id: "4", publieLe: "2026-12-21T09:00:00Z", publication: { etudeRevision: 2, rapport: {} }, sources: [
      { id: "gdver_a", revision: "e1", titre: "Source A", fournisseur: "F", version: null, periode: "2025", licence: "L", attribution: null,
        droits: { consultation: "autorise", calcul: "refuse", export: "autre" }, disponible: false, motif: "version_retiree", usage: null },
      { id: "", revision: "e2" },
      "x",
    ] };
    expect(lireDetail(brut)?.sources).toEqual([
      { id: "gdver_a", revision: "e1", titre: "Source A", fournisseur: "F", version: null, periode: "2025", licence: "L", attribution: null,
        droits: { consultation: "autorise", calcul: "refuse" }, disponible: false, motif: "version_retiree", usage: null },
    ]);
    expect(lireDetail({ ...brut, sources: "x" })?.sources).toEqual([]);
  });

  it("relit les transmissions et le projet, en écartant un état inconnu", () => {
    expect(lireTransmissions({ projet: { id: "p1", code: "PRJ-01", nom: "R" }, transmissions: [
      { id: "1", etat: "approuvee", creeLe: "2026-12-21T09:00:00Z", decideLe: "2026-12-21T10:00:00Z", motif: "Conforme" },
      { id: "2", etat: "perimee", creeLe: "2026-12-21T09:00:00Z" },
      { id: "3", etat: "non-validee", creeLe: "2026-12-21T09:00:00Z", decideLe: null, motif: null },
    ] })).toEqual({ projet: { id: "p1", code: "PRJ-01", nom: "R" }, transmissions: [
      { id: "1", etat: "approuvee", creeLe: "2026-12-21T09:00:00Z", decideLe: "2026-12-21T10:00:00Z", motif: "Conforme" },
      { id: "3", etat: "non-validee", creeLe: "2026-12-21T09:00:00Z", decideLe: null, motif: null },
    ], suspendues: [] });
    expect(lireTransmissions(undefined)).toEqual({ projet: null, transmissions: [], suspendues: [] });
    expect(lireTransmissions({ sources: [{ id: "v1", titre: "Prix témoins", motif: "usage_refuse", usage: "export" }] }).suspendues)
      .toEqual([{ id: "v1", titre: "Prix témoins", export: true }]);
  });

  it("nomme la source qui empêche la transmission, et distingue un export non autorisé", () => {
    expect(sourcesRefusees({ error: "source_reference_unavailable", sources: [
      { id: "v1", titre: "Prix témoins", motif: "usage_refuse", usage: "export" }, { id: "v2", titre: null, motif: "introuvable", usage: null }, { titre: "sans identifiant" },
    ] })).toEqual([{ id: "v1", titre: "Prix témoins", export: true }, { id: "v2", titre: null, export: false }]);
    expect(sourcesRefusees(undefined)).toEqual([]);
  });

  it("propose chaque couple ordonné de scénarios retenus, dans l'ordre de l'étude", () => {
    expect(comparaisonsPossibles(S, new Set(["C", "A"]))).toEqual([{ reference: "A", compare: "C" }, { reference: "C", compare: "A" }]);
    expect(comparaisonsPossibles(S, new Set(["A"]))).toEqual([]);
    expect(cleComparaison({ reference: "A", compare: "C" })).toBe('["A","C"]');
  });

  it("construit le corps de publication et ignore une comparaison hors des scénarios retenus", () => {
    expect(corpsPublication({ scenarios: [], comparaison: null, conclusion: "", limites: [] }, 1, "r")).toBeNull();
    expect(corpsPublication({ scenarios: ["A", "B"], comparaison: { reference: "A", compare: "B" }, conclusion: "  Retenu  ", limites: [" L1 ", "", "  "] }, 3, "r"))
      .toEqual({ requestId: "r", revision: 3, scenarios: ["A", "B"], comparaison: { reference: "A", compare: "B" }, conclusion: "Retenu", limites: ["L1"] });
    expect(corpsPublication({ scenarios: ["A"], comparaison: { reference: "A", compare: "B" }, conclusion: " ", limites: [] }, 1, "r"))
      .toMatchObject({ comparaison: null, conclusion: null });
  });

  it("nomme les scénarios d'une situation, en gardant l'identifiant d'un scénario retiré", () => {
    expect(nomsScenarios(["B", "Z"], S)).toBe("Programme B, Z");
  });
});

describe("ECO-A17 : usage refusé depuis la publication (relecture P3)", () => {
  const tout = { consultation: "autorise", stockage: "autorise", calcul: "autorise" } as const;
  it("signale le calcul puis le stockage, refusés ou non qualifiés, comme la règle de publication du serveur", () => {
    expect(usageRefuseDepuisPublication({ disponible: true, droits: tout })).toBeNull();
    expect(usageRefuseDepuisPublication({ disponible: true, droits: { ...tout, calcul: "refuse" } })).toBe("calcul");
    expect(usageRefuseDepuisPublication({ disponible: true, droits: { ...tout, stockage: "refuse" } })).toBe("stockage");
    expect(usageRefuseDepuisPublication({ disponible: true, droits: { ...tout, calcul: "refuse", stockage: "refuse" } })).toBe("calcul");
    expect(usageRefuseDepuisPublication({ disponible: true, droits: { ...tout, stockage: "inconnu" } })).toBe("stockage");
    expect(usageRefuseDepuisPublication({ disponible: true, droits: { consultation: "autorise", calcul: "autorise" } })).toBe("stockage");
    expect(usageRefuseDepuisPublication({ disponible: true, droits: null })).toBe("calcul");
  });
  it("laisse une source déjà indisponible à son propre motif", () => {
    expect(usageRefuseDepuisPublication({ disponible: false, droits: { ...tout, calcul: "refuse" } })).toBeNull();
  });
});
