import { describe, expect, it } from "vitest";
import {
  cleComparaison, comparaisonsPossibles, corpsPublication, dateDuJour, lireDetail, lireProjet, lirePublications, lireTransmissions, nomsScenarios,
  EnvoisPublication, redactionDe, redactionEnAttente, redactionPubliee,
} from "./publication";

const S = [{ id: "A", nom: "Programme A" }, { id: "B", nom: "Programme B" }, { id: "C", nom: "Programme C" }];

describe("L08c : logique de l'onglet Publier", () => {
  it("écrit la date du jour en heure suisse au format de la langue", () => {
    expect(dateDuJour("2026-12-21T23:30:00Z", "fr")).toBe("22.12.2026");
    expect(dateDuJour("2026-12-21T09:00:00Z", "en")).toBe("21/12/2026");
    expect(dateDuJour("pas une date", "fr")).toBe("pas une date");
  });

  it("garde une conclusion ou une limite écrite jusqu'à sa publication", () => {
    const vide = redactionDe(null, "1", 1);
    expect([redactionEnAttente(null), redactionEnAttente(vide), redactionEnAttente({ ...vide, limites: ["  "] })]).toEqual([false, false, false]);
    const ecrite = { ...vide, conclusion: "À confirmer" };
    expect(redactionEnAttente(ecrite)).toBe(true);
    expect(redactionEnAttente({ ...vide, limites: ["", "Hors foncier"] })).toBe(true);
    expect(redactionDe(ecrite, "1", 2)).toEqual({ ...ecrite, revision: 2 });
    expect(redactionDe(ecrite, "2", 1)).toEqual({ ...vide, etude: "2" });
    const publiee = redactionPubliee(ecrite, ecrite)!;
    expect(redactionEnAttente(publiee)).toBe(false);
    expect(redactionDe(publiee, "1", 1)).toEqual(publiee);
    expect(redactionDe(publiee, "1", 2)).toEqual({ ...vide, revision: 2 });
    expect(redactionEnAttente({ ...publiee, conclusion: "Confirmé" })).toBe(true);
  });

  it("réponse tardive : un texte réécrit, celui d'une autre étude ou une rédaction abandonnée ne sont pas touchés", () => {
    const envoyee = { ...redactionDe(null, "1", 1), conclusion: "Version 1" };
    const reecrite = { ...envoyee, conclusion: "Version 2" };
    const autre = { ...redactionDe(null, "2", 1), conclusion: "Version 1" };
    expect(redactionPubliee(reecrite, envoyee)).toBe(reecrite);
    expect(redactionPubliee(autre, envoyee)).toBe(autre);
    expect(redactionPubliee(null, envoyee)).toBeNull();
    expect(redactionEnAttente(redactionPubliee(envoyee, envoyee))).toBe(false);
  });

  it("une seule publication à la fois par étude ; un même contenu garde son identifiant de demande", () => {
    let n = 0;
    const envois = new EnvoisPublication(() => `r${++n}`);
    const corps = { revision: 1, conclusion: "Retenu" };
    expect(envois.partir("1", corps)).toBe("r1");
    expect(envois.partir("1", corps)).toBeNull();
    expect(envois.partir("1", { ...corps, conclusion: "Autre" })).toBeNull();
    expect([envois.occupe("1"), envois.occupe("2")]).toEqual([true, false]);
    expect(envois.partir("2", corps)).toBe("r2");
    envois.finir("1");
    expect(envois.partir("1", { ...corps })).toBe("r1");
    envois.finir("1");
    expect(envois.partir("1", { ...corps, conclusion: "Autre" })).toBe("r3");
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
    ] })).toEqual([
      { id: "2", revision: 3, publieLe: "2026-12-21T09:00:00Z", situation: { etat: "a-jour" } },
      { id: "1", revision: 1, publieLe: "2026-12-20T09:00:00Z", situation: { etat: "revision-posterieure", scenariosModifies: ["B"], scenariosRetires: [] } },
      { id: "9", revision: 2, publieLe: "2026-12-20T09:00:00Z", situation: null },
    ]);
    expect(lirePublications(null)).toEqual([]);
  });

  it("ne garde du détail que la révision, la date, la conclusion et la situation", () => {
    const brut = { id: "4", publieLe: "2026-12-21T09:00:00Z", situation: { etat: "a-jour" },
      publication: { etudeRevision: 2, rapport: { question: "Q", conclusion: "Conclusion", totaux: { montant: 1 } } } };
    expect(lireDetail(brut)).toEqual({ id: "4", revision: 2, publieLe: "2026-12-21T09:00:00Z", conclusion: "Conclusion", situation: { etat: "a-jour" }, suspendue: false });
    // Revue D #881 : source retirée, références seules ; la publication reste lisible, suspendue, sans conclusion.
    const suspendue = lireDetail({ ...brut, publication: { etudeRevision: 2 }, usage: { etat: "suspendu", motif: "source_indisponible", sources: ["v"] } });
    expect(suspendue).toMatchObject({ revision: 2, conclusion: null, suspendue: true });
    expect(lireDetail({ ...brut, publication: { etudeRevision: 2 } })).toBeNull();
    expect(lireDetail({ ...brut, publication: { etudeRevision: 2, rapport: { conclusion: "" } } })?.conclusion).toBeNull();
    expect(lireDetail({ ...brut, publication: { rapport: {} } })).toBeNull();
  });

  it("relit les transmissions et le projet, en écartant un état inconnu", () => {
    expect(lireTransmissions({ projet: { id: "p1", code: "PRJ-01", nom: "R" }, transmissions: [
      { id: "1", etat: "approuvee", creeLe: "2026-12-21T09:00:00Z", decideLe: "2026-12-21T10:00:00Z", motif: "Conforme" },
      { id: "2", etat: "perimee", creeLe: "2026-12-21T09:00:00Z" },
      { id: "3", etat: "non-validee", creeLe: "2026-12-21T09:00:00Z", decideLe: null, motif: null },
    ] })).toEqual({ projet: { id: "p1", code: "PRJ-01", nom: "R" }, transmissions: [
      { id: "1", etat: "approuvee", creeLe: "2026-12-21T09:00:00Z", decideLe: "2026-12-21T10:00:00Z", motif: "Conforme" },
      { id: "3", etat: "non-validee", creeLe: "2026-12-21T09:00:00Z", decideLe: null, motif: null },
    ] });
    expect(lireTransmissions(undefined)).toEqual({ projet: null, transmissions: [] });
  });

  it("propose chaque couple ordonné de scénarios retenus, dans l'ordre de l'étude", () => {
    expect(comparaisonsPossibles(S, new Set(["C", "A"]))).toEqual([{ reference: "A", compare: "C" }, { reference: "C", compare: "A" }]);
    expect(comparaisonsPossibles(S, new Set(["A"]))).toEqual([]);
    expect(cleComparaison({ reference: "A", compare: "C" })).toBe('["A","C"]');
  });

  it("construit le corps de publication et ignore une comparaison hors des scénarios retenus", () => {
    expect(corpsPublication({ scenarios: [], comparaison: null, conclusion: "", limites: [] }, 1)).toBeNull();
    expect(corpsPublication({ scenarios: ["A", "B"], comparaison: { reference: "A", compare: "B" }, conclusion: "  Retenu  ", limites: [" L1 ", "", "  "] }, 3))
      .toEqual({ revision: 3, scenarios: ["A", "B"], comparaison: { reference: "A", compare: "B" }, conclusion: "Retenu", limites: ["L1"] });
    expect(corpsPublication({ scenarios: ["A"], comparaison: { reference: "A", compare: "B" }, conclusion: " ", limites: [] }, 1))
      .toMatchObject({ comparaison: null, conclusion: null });
  });

  it("nomme les scénarios d'une situation, en gardant l'identifiant d'un scénario retiré", () => {
    expect(nomsScenarios(["B", "Z"], S)).toBe("Programme B, Z");
  });
});
