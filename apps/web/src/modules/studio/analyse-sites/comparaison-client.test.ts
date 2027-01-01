import { beforeEach, expect, it, vi } from "vitest";

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/api", () => ({ apiRequest }));
vi.mock("../../../lib/auth-context", () => ({ useAuth: vi.fn() }));

import en from "../../../lib/i18n/en.json";
import { lireComparaisonRevision, lireComparaisonServeur } from "./comparaison-client";
import { MComparaison } from "./messages";

const cible = { id: "72", revision: 5 };
const opaque = { etat: "non_evaluee", motif: "droit_indisponible" };
const sceau = {
  format: "studio.comparison-seal/1",
  intention: { format: "studio.comparison-intent/1", variantes: [], criteres: [], contraintes: [], profils: [] },
  preuves: [],
  evaluation: { variantes: [], profils: [], sensibilite: { etat: "non_evaluee", motif: "profils_insuffisants" } },
};
const variante = { scenario: { id: "scenario-recette", revision: "r1" }, definition: { id: "definition-recette", revision: "r1" } };
const sansPreuve = {
  ...sceau,
  intention: { ...sceau.intention, variantes: [variante] },
  evaluation: { ...sceau.evaluation, variantes: [{
    ...variante, etat: "non_evaluee", motif: "preuve_absente", criteres: [], contraintes: [],
  }] },
};
const titre = "Variante synthétique de recette";
const preuve = { ...variante, etat: "qualifiee", titre, criteres: [], contraintes: [] };
const titreAffiche = {
  ...sansPreuve,
  evaluation: { ...sansPreuve.evaluation, variantes: [{ ...variante, etat: "admissible", titre, criteres: [], contraintes: [] }] },
};

beforeEach(() => {
  apiRequest.mockReset();
});

it("distingue l’absence historique, le sceau et l’occultation des droits", () => {
  expect(lireComparaisonServeur(undefined)).toBeUndefined();
  expect(lireComparaisonServeur(sceau)).toEqual(sceau);
  expect(lireComparaisonServeur(opaque)).toEqual(opaque);
  expect(lireComparaisonServeur(sceau, true)).toEqual(opaque);
  expect(lireComparaisonServeur(undefined, true)).toBeUndefined();
});

it.each([
  { ...opaque, intention: sceau.intention },
  { ...opaque, preuves: sceau.preuves },
  { ...opaque, motif: "source-retiree-recette" },
  { ...sceau, format: "studio.comparison-seal/2" },
  { ...sceau, evaluation: { ...sceau.evaluation, score: 0.5 } },
  { ...sceau, intention: { ...sceau.intention, preuves: [] } },
])("refuse une projection mal formée ou des métadonnées sur une occultation", projection => {
  expect(() => lireComparaisonServeur(projection)).toThrow();
});

it("exige une preuve du même scénario et de la même définition pour afficher le titre", () => {
  const avecPreuve = { ...titreAffiche, preuves: [preuve] };
  expect(lireComparaisonServeur(avecPreuve)).toEqual(avecPreuve);
  expect(() => lireComparaisonServeur(titreAffiche)).toThrow("studio05_comparaison_provenance_incoherente");
  expect(() => lireComparaisonServeur({
    ...titreAffiche, preuves: [{ ...preuve, definition: { ...variante.definition, revision: "r2" } }],
  })).toThrow("studio05_comparaison_provenance_incoherente");
});

it("refuse un score attaché à un scénario dont la preuve vise une autre révision", async () => {
  const projection = {
    ...sansPreuve,
    preuves: [{ ...preuve, scenario: { ...variante.scenario, revision: "r2" } }],
    intention: { ...sansPreuve.intention, profils: [{ id: "jeu-de-recette", poids: [] }] },
    evaluation: { ...sansPreuve.evaluation, profils: [{
      id: "jeu-de-recette", total: 100, etat: "non_evaluee", motif: "variantes_insuffisantes", classement: [],
      scores: [{ scenario: variante.scenario, etat: "evaluee", score: 0, contributions: [] }],
    }] },
  };
  apiRequest.mockResolvedValue({ ...cible, comparaison: projection });
  await expect(lireComparaisonRevision(cible, new AbortController().signal)).rejects.toThrow("studio05_comparaison_provenance_incoherente");
});

it("relit le GET exact avec signal d’annulation et hors cache", async () => {
  const signal = new AbortController().signal;
  apiRequest.mockResolvedValue({ ...cible, comparaison: sceau });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "scellee", sceau, reglementsRemplaces: [] });
  expect(apiRequest.mock.calls).toEqual([["/studio05/api/studies/72/versions/5", { cache: "no-store", signal }]]);
});

it("ignore une comparaison présente dans la configuration et respecte l’occultation top-level", async () => {
  const signal = new AbortController().signal;
  apiRequest.mockResolvedValueOnce({ ...cible, configuration: { comparaison: sceau } })
    .mockResolvedValueOnce({ ...cible, comparaison: opaque })
    .mockResolvedValueOnce({ ...cible, comparaison: sceau, contexteIndisponible: true });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "absente" });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "occultee", motif: "droit_indisponible" });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "occultee", motif: "droit_indisponible" });
});

it("dit ce qui a changé dans le contexte quand le serveur le sait, sans jamais rejeter une réponse pour un motif inconnu", async () => {
  const signal = new AbortController().signal;
  const reponse = { ...cible, comparaison: opaque, contexteIndisponible: true };
  apiRequest.mockResolvedValueOnce({ ...reponse, motifContexte: "zone_modifiee" })
    .mockResolvedValueOnce({ ...reponse, motifContexte: "autre" })
    .mockResolvedValueOnce({ ...cible, comparaison: opaque, motifContexte: "zone_modifiee" });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "occultee", motif: "zone_modifiee" });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "occultee", motif: "droit_indisponible" });
  await expect(lireComparaisonRevision(cible, signal)).resolves.toEqual({ etat: "occultee", motif: "droit_indisponible" });
});

it.each([{ id: "73", revision: 5 }, { id: "72", revision: 6 }])("refuse une autre étude ou révision même munie d’un sceau", async version => {
  apiRequest.mockResolvedValue({ ...version, comparaison: sceau });
  await expect(lireComparaisonRevision(cible, new AbortController().signal)).rejects.toThrow("studio05_revision_incompatible");
});

it("ne lance aucune requête pour une cible invalide ou une opération déjà annulée", async () => {
  await expect(lireComparaisonRevision({ id: "!", revision: 5 }, new AbortController().signal)).rejects.toThrow();
  const controleur = new AbortController();
  controleur.abort();
  await expect(lireComparaisonRevision(cible, controleur.signal)).rejects.toHaveProperty("name", "AbortError");
  expect(apiRequest).not.toHaveBeenCalled();
});

it("écarte une réponse tardive après annulation de la lecture", async () => {
  let terminer!: (valeur: unknown) => void;
  apiRequest.mockReturnValue(new Promise(resolve => { terminer = resolve; }));
  const controleur = new AbortController();
  const lecture = lireComparaisonRevision(cible, controleur.signal);
  controleur.abort();
  terminer({ ...cible, comparaison: sceau });
  await expect(lecture).rejects.toHaveProperty("name", "AbortError");
});

it("a une traduction anglaise pour chaque texte de l'onglet Comparer", () => {
  const textes = (v: unknown): string[] => typeof v === "string" ? [v] : Object.values(v as object).flatMap(textes);
  expect(textes(MComparaison).filter((texte) => !Object.hasOwn(en, texte))).toEqual([]);
});
