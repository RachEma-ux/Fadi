import { IntentionComparaisonSchema, type IntentionComparaison, type PreuvesComparaison } from "@parcours/domain-model";
import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import type { Executeur } from "./geodata/acces.js";
import {
  relireComparaisonStudio05,
  scellerComparaisonStudio05,
  SceauComparaisonStudio05Schema,
  type AutoriteComparaisonStudio05,
  type ContexteComparaisonStudio05,
} from "./studio05-comparaison.js";

const ref = (id: string) => ({ id, revision: "r1" });
const critere = { id: "longueur", definition: ref("critere-recette"), repere: { bas: 0, haut: 10, unite: "m", sens: "maximiser" } } as const;
const variantes = ["a", "b"].map(id => ({ scenario: ref(`variante-${id}`), definition: ref(`definition-${id}`) }));
const intention: IntentionComparaison = {
  format: "studio.comparison-intent/1", variantes, criteres: [critere], contraintes: [],
  profils: [{ id: "initial", poids: [{ critereId: critere.id, points: 80 }] },
    { id: "varie", poids: [{ critereId: critere.id, points: 20 }] }],
};
const sources = [ref("source-revisionnee-de-recette")];
const provenance = {
  sources, qualite: ref("qualification-recette"), droits: [ref("droits-recette")],
};
const preuves: PreuvesComparaison = variantes.map((variante, i) => ({
  ...variante, etat: "qualifiee", titre: `Titre interne de la variante ${i}`,
  criteres: [{
    critereId: critere.id, definition: critere.definition, etat: "qualifiee", valeur: i * 10, unite: "m",
    preuve: { ...provenance, resultat: ref(`resultat-${i}`) },
    base: {
      perimetre: ref("perimetre-recette"), repere: ref("repere-recette"), periode: null,
      methode: ref("methode-recette"), parametres: {}, resolution: null,
      couverture: { emprise: ref("emprise-recette"), proportion: 1 }, sources, nature: "observed",
    },
  }],
  contraintes: [],
}));
const cadre = { nom: "Étude synthétique", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
const contexte: ContexteComparaisonStudio05 = {
  etudeId: "41", revision: 2, sources,
  configuration: {
    schema: "studio05-brouillon/1", cadre, revision: 2, references: [], poids: [35, 30, 20, 15],
    contraintes: true, mode: "Environnemental", vue: "Perspective", recit: [],
    couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" },
  },
};
const ex = { query: vi.fn() } as unknown as Executeur;
const autorite = {
  capturer: vi.fn<AutoriteComparaisonStudio05["capturer"]>(),
  autoriser: vi.fn<AutoriteComparaisonStudio05["autoriser"]>(),
};
const opaque = { etat: "non_evaluee", motif: "droit_indisponible" };

beforeEach(() => {
  vi.resetAllMocks();
  autorite.capturer.mockResolvedValue(preuves);
  autorite.autoriser.mockResolvedValue(true);
});

it("scelle l’intention sans preuve ni score en l’absence d’un producteur raccordé", async () => {
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, intention);
  expect(sceau).toMatchObject({
    format: "studio.comparison-seal/1", intention, preuves: [],
    evaluation: { variantes: [
      { etat: "non_evaluee", motif: "definition_introuvable" }, { etat: "non_evaluee", motif: "definition_introuvable" },
    ], profils: [{ classement: [] }, { classement: [] }] },
  });
  expect(sceau.evaluation.profils.every(profil => profil.scores.every(score => !("score" in score)))).toBe(true);
  expect(await relireComparaisonStudio05(ex, "compte-recette", JSON.parse(JSON.stringify(sceau)), "export")).toEqual(sceau);
  expect(ex.query).not.toHaveBeenCalled();
});

it("fige les deux jeux à partir de la même capture et relit la sortie sans rappeler le producteur", async () => {
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, intention, autorite);
  expect(autorite.capturer).toHaveBeenCalledTimes(1);
  expect(autorite.capturer).toHaveBeenCalledWith(ex, "compte-recette", contexte, intention);
  expect(autorite.autoriser).toHaveBeenCalledTimes(2);
  expect(autorite.autoriser).toHaveBeenCalledWith(ex, "compte-recette", preuves[0], ["consultation", "calcul", "stockage"]);
  expect(sceau.preuves).toEqual(preuves);
  expect(sceau.evaluation.profils).toMatchObject([
    { id: "initial", classement: [{ scenarios: [variantes[1]!.scenario] }, { scenarios: [variantes[0]!.scenario] }] },
    { id: "varie", classement: [{ scenarios: [variantes[1]!.scenario] }, { scenarios: [variantes[0]!.scenario] }] },
  ]);

  const historique = JSON.parse(JSON.stringify(sceau));
  autorite.capturer.mockRejectedValue(new Error("Le producteur est indisponible après le scellement."));
  autorite.autoriser.mockClear();
  expect(await relireComparaisonStudio05(ex, "compte-recette", historique, "consultation", autorite)).toEqual(sceau);
  expect(autorite.capturer).toHaveBeenCalledTimes(1);
  expect(autorite.autoriser).toHaveBeenCalledWith(ex, "compte-recette", preuves[0], ["consultation", "calcul"]);
  expect(autorite.autoriser).toHaveBeenCalledWith(ex, "compte-recette", preuves[1], ["consultation", "calcul"]);
});

it("occulte la comparaison si un compte ou un export perd un seul droit courant", async () => {
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, intention, autorite);
  autorite.autoriser.mockImplementation(async (_ex, compte, preuve, usages) =>
    compte === "compte-recette" && (preuve.scenario.id !== variantes[1]!.scenario.id || !usages.includes("export")));
  expect(await relireComparaisonStudio05(ex, "compte-recette", sceau, "consultation", autorite)).toEqual(sceau);
  expect(await relireComparaisonStudio05(ex, "autre-compte", sceau, "consultation", autorite)).toEqual(opaque);
  expect(await relireComparaisonStudio05(ex, "compte-recette", sceau, "export", autorite)).toEqual(opaque);
  expect(autorite.autoriser).toHaveBeenCalledWith(ex, "compte-recette", preuves[1], ["consultation", "calcul", "export"]);
  expect(await relireComparaisonStudio05(ex, "compte-recette", sceau, "consultation")).toEqual(opaque);
  expect(autorite.capturer).toHaveBeenCalledTimes(1);
  expect(sceau.preuves).toEqual(preuves);
});

it("ne stocke aucune valeur ni provenance dont le calcul ou le stockage est refusé", async () => {
  autorite.autoriser.mockResolvedValue(false);
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, intention, autorite);
  expect(sceau.preuves).toEqual(variantes.map(variante => ({ ...variante, etat: "non_evaluee", motif: "droit_indisponible" })));
  expect(JSON.stringify(sceau)).not.toContain(sources[0]!.id);
  expect(JSON.stringify(sceau)).not.toContain("Titre interne");
  expect(await relireComparaisonStudio05(ex, "compte-recette", sceau, "consultation", autorite)).toEqual(opaque);
});

it("refuse une capture d’une révision de scénario étrangère à l’intention", async () => {
  autorite.capturer.mockResolvedValue([{ ...preuves[0]!, scenario: { ...variantes[0]!.scenario, revision: "r2" } }]);
  await expect(scellerComparaisonStudio05(ex, "compte-recette", contexte, intention, autorite)).rejects.toThrow("Preuves hors intention");
  expect(autorite.autoriser).not.toHaveBeenCalled();
});

it("refuse une sortie scellée qui injecte une référence ou une valeur étrangère aux preuves", async () => {
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, intention, autorite);
  const [premiere, ...suite] = sceau.evaluation.variantes;
  const [ligne] = premiere!.criteres;
  expect(SceauComparaisonStudio05Schema.safeParse({
    ...sceau, evaluation: { ...sceau.evaluation, variantes: [{ ...premiere, criteres: [{ ...ligne, valeur: 7 }] }, ...suite] },
  }).success).toBe(false);
  expect(SceauComparaisonStudio05Schema.safeParse({
    ...sceau, evaluation: { ...sceau.evaluation, variantes: [{ ...premiere, scenario: ref("variante-etrangere") }, ...suite] },
  }).success).toBe(false);
});

const empreinte = (valeur: unknown) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex");

it("scelle et relit une intention /1 à l'octet près, comme avant les intitulés", async () => {
  // Empreinte relevée sur le code d'avant le format /2 (d9106264), avec la même intention et les mêmes preuves.
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, intention, autorite);
  expect(empreinte(sceau)).toBe("587cea8f6ef7bb0658391ea5dec09bab9aaca48cd49c4d4641f80189f411f295");
  const stocke = JSON.parse(JSON.stringify(sceau)) as unknown;
  const relu = await relireComparaisonStudio05(ex, "compte-recette", stocke, "export", autorite);
  expect(empreinte(relu)).toBe(empreinte(sceau));
});

it("scelle un critère nommé sans définition et refuse une ligne qui lui en prête une", async () => {
  const nommee = IntentionComparaisonSchema.parse({
    format: "studio.comparison-intent/2", variantes, contraintes: [], profils: [],
    criteres: [{ id: "saisi", intitule: "Critère de recette" }],
  });
  const sceau = await scellerComparaisonStudio05(ex, "compte-recette", contexte, nommee);
  expect(sceau.intention).toEqual(nommee);
  const ligne = { critereId: "saisi", etat: "non_evaluee", motif: "critere_non_relie" };
  expect(sceau.evaluation.variantes.map(v => v.criteres)).toEqual([[ligne], [ligne]]);
  expect(await relireComparaisonStudio05(ex, "compte-recette", JSON.parse(JSON.stringify(sceau)), "consultation")).toEqual(sceau);
  const pretee = structuredClone(sceau) as { evaluation: { variantes: { criteres: unknown[] }[] } };
  pretee.evaluation.variantes[0]!.criteres = [{ ...ligne, motif: "preuve_absente", definition: ref("inventee") }];
  expect(SceauComparaisonStudio05Schema.safeParse(pretee).success).toBe(false);
});
