import { definitionDeCritere, evaluerComparaison, IntentionComparaisonSchema, type IntentionComparaison } from "@parcours/domain-model";
import { describe, expect, it } from "vitest";
import { contrainteVide, controlerContrainte, controlerLigne, intentionDeSaisie, ligneVide, lireNombre, lirePoids, ouvrirSaisie, placeRestante, saisieModifiee, saisieValide, seuilExtreme, totalPoids, type LigneCritere } from "./saisie-criteres";
import { phraseMaximum } from "./CriteresEtPoids";
import { MComparaison } from "./messages";

const definition = definitionDeCritere({ id: "c1", empreinte: "a".repeat(64) });
const ref = (id: string) => ({ id, revision: "r1" });
const ancienne: IntentionComparaison = {
  format: "studio.comparison-intent/1",
  variantes: [{ scenario: ref("scenario"), definition: ref("definition") }],
  criteres: [
    { id: "c1", definition: ref("d1"), repere: { bas: 0.1, haut: 4.5, unite: "m", sens: "minimiser" } },
    { id: "c2", definition: ref("d2") },
  ],
  contraintes: [{ id: "k", definition: ref("dk"), controle: { type: "documentaire" } }],
  profils: [{ id: "jeu-2", poids: [{ critereId: "c1", points: 40 }, { critereId: "c2", points: 0 }] }],
};
const nomme = (champs: Partial<LigneCritere> = {}): LigneCritere => ({ ...ligneVide("n1"), intitule: "Critère de recette", ...champs });

describe("saisie des critères de Comparer", () => {
  it("ne préremplit rien", () => {
    expect(ouvrirSaisie(null)).toEqual({ base: null, lignes: [], variantes: [], contraintes: [] });
    expect(ligneVide("x")).toEqual({ id: "x", mesure: false, intitule: "", poids: ["", ""], sens: "", unite: "", bas: "", haut: "", retire: false });
    expect(intentionDeSaisie(ouvrirSaisie(null))).toBeNull();
    expect(saisieModifiee(ouvrirSaisie(null))).toBe(false);
  });

  it("rend une intention /1 non modifiée telle quelle, même après un aller-retour de frappe", () => {
    const ouverte = ouvrirSaisie(ancienne);
    expect(ouverte.lignes[0]).toMatchObject({ intitule: "", poids: ["40", ""], bas: "0,1", haut: "4,5" });
    expect(saisieValide(ouverte)).toBe(true);
    const revenue = { ...ouverte, lignes: ouverte.lignes.map(l => ({ ...l, bas: l.bas.replace(",", "."), unite: l.unite && ` ${l.unite} ` })) };
    expect(saisieModifiee(revenue)).toBe(false);
    expect(intentionDeSaisie(revenue)).toBe(ancienne);
  });

  it("écrit une modification en /2 sans toucher aux définitions, variantes, contraintes ni identifiants", () => {
    const ouverte = ouvrirSaisie(ancienne);
    const [premier, second] = ouverte.lignes as [LigneCritere, LigneCritere];
    const intention = intentionDeSaisie({ ...ouverte, lignes: [{ ...premier, intitule: " Hauteur " }, { ...second, poids: ["0", "10"] }] });
    expect(intention).toEqual({
      ...ancienne, format: "studio.comparison-intent/2",
      criteres: [{ ...ancienne.criteres[0], intitule: "Hauteur" }, ancienne.criteres[1]],
      profils: [ancienne.profils[0], { id: "jeu-2-bis", poids: [{ critereId: "c2", points: 10 }] }],
    });
    expect(IntentionComparaisonSchema.parse(intention)).toEqual(intention);
  });

  it("garde une contrainte d'une autre nature telle quelle, et permet seulement de la retirer", () => {
    const ouverte = ouvrirSaisie(ancienne);
    const [reprise] = ouverte.contraintes;
    expect(reprise).toMatchObject({ autre: ancienne.contraintes[0], condition: "", seuil: "" });
    expect(controlerContrainte(reprise!)).toEqual({});
    expect(intentionDeSaisie({ ...ouverte, contraintes: [{ ...reprise!, retire: true }] })!.contraintes).toEqual([]);
  });

  it("exige une couche, une condition et un seuil de 0 à 100, sans rien proposer", () => {
    const vide = contrainteVide("s");
    expect(vide).toEqual({ id: "s", condition: "", seuil: "", retire: false });
    expect(controlerContrainte(vide)).toEqual({ couche: true, condition: true, seuil: true });
    expect(saisieValide({ ...ouvrirSaisie(null), contraintes: [vide] })).toBe(false);
    const complete = { ...vide, definition, condition: "<=", seuil: "12,5" } as const;
    expect(controlerContrainte(complete)).toEqual({});
    for (const seuil of ["", "-1", "100,1", "dix"]) expect(controlerContrainte({ ...complete, seuil })).toEqual({ seuil: true });
    expect(controlerContrainte({ ...vide, retire: true })).toEqual({});
    const intention = intentionDeSaisie({ ...ouvrirSaisie(null), contraintes: [complete, { ...vide, id: "r", retire: true }] })!;
    expect(IntentionComparaisonSchema.parse(intention)).toEqual(intention);
    expect(intention.contraintes).toEqual([{ id: "s", definition, controle: { type: "seuil", comparateur: "<=", seuil: 12.5, unite: "%" } }]);
    const relue = ouvrirSaisie(intention);
    expect(relue.contraintes).toEqual([complete]);
    expect(saisieModifiee({ ...relue, contraintes: [{ ...complete, seuil: " 12.50 " }] })).toBe(false);
    expect(saisieModifiee({ ...relue, contraintes: [{ ...complete, condition: ">=" }] })).toBe(true);
  });

  it("signale un seuil au bord de l'échelle, dans le seul sens où la distance tranche", () => {
    const lire = (condition: "<=" | ">=", seuil: string) => seuilExtreme({ ...contrainteVide("s"), condition, seuil });
    expect([lire("<=", "0"), lire(">=", "100"), lire("<=", "0,0")]).toEqual([true, true, true]);
    expect([lire(">=", "0"), lire("<=", "100"), lire("<=", "1"), lire("<=", "")]).toEqual([false, false, false, false]);
  });

  it("exige un intitulé pour un critère nouveau et un repère complet ou vide", () => {
    expect(controlerLigne(ligneVide("x"))).toEqual({ intitule: "intitule" });
    expect(controlerLigne(nomme())).toEqual({});
    expect(controlerLigne(nomme({ sens: "maximiser", bas: "1" }))).toEqual({ unite: "repereIncomplet", haut: "repereIncomplet" });
    const complet = { sens: "maximiser", unite: "m", bas: "1", haut: "2,5" } as const;
    expect(controlerLigne(nomme(complet))).toEqual({});
    expect(controlerLigne(nomme({ ...complet, haut: "1" }))).toEqual({ haut: "ordre" });
    expect(controlerLigne(nomme({ ...complet, bas: "un" }))).toEqual({ bas: "nombre" });
    expect(controlerLigne(nomme({ poids: ["101", "2,5"] }))).toEqual({ poids1: "poids", poids2: "poids" });
    expect(controlerLigne({ ...ligneVide("x"), retire: true })).toEqual({});
  });

  it("garde un poids vide non saisi, distinct de zéro", () => {
    expect(lirePoids("")).toBeUndefined();
    expect(lirePoids("0")).toBe(0);
    expect(lireNombre("")).toBeUndefined();
    const lignes = [nomme({ poids: ["40", ""] }), { ...nomme(), id: "n2" }];
    expect(totalPoids(lignes, 0)).toEqual({ total: 40, nonSaisis: 1 });
    expect(totalPoids(lignes, 1)).toEqual({ total: null, nonSaisis: 2 });
    const intention = intentionDeSaisie({ base: null, variantes: [], contraintes: [], lignes })!;
    expect(intention.profils).toEqual([{ id: "jeu-1", poids: [{ critereId: "n1", points: 40 }] }]);
    expect(evaluerComparaison(intention, []).profils[0]).toMatchObject({ etat: "non_evaluee", motif: "poids_absent" });
  });

  it("garde sa place à un second jeu saisi seul", () => {
    const intention = intentionDeSaisie({ base: null, variantes: [], contraintes: [], lignes: [nomme({ poids: ["", "7"] })] })!;
    expect(intention.profils).toEqual([{ id: "jeu-1", poids: [] }, { id: "jeu-2", poids: [{ critereId: "n1", points: 7 }] }]);
    expect(IntentionComparaisonSchema.safeParse(intention).success).toBe(true);
    expect(ouvrirSaisie(intention).lignes[0]!.poids).toEqual(["", "7"]);
  });

  it("retire un critère et ses poids à l'enregistrement, et le rétablit sans trace", () => {
    const ouverte = ouvrirSaisie(ancienne);
    const retirer = (retire: boolean) => ({ ...ouverte, lignes: ouverte.lignes.map((l, i) => i === 0 ? { ...l, retire } : l) });
    const intention = intentionDeSaisie(retirer(true))!;
    expect(intention.criteres.map(c => c.id)).toEqual(["c2"]);
    expect(intention.profils).toEqual([{ id: "jeu-2", poids: [{ critereId: "c2", points: 0 }] }]);
    expect(intentionDeSaisie(retirer(false))).toBe(ancienne);
    const seule = intentionDeSaisie({ base: null, variantes: [], contraintes: [], lignes: [nomme()] })!;
    const vide = ouvrirSaisie(seule);
    expect(intentionDeSaisie({ ...vide, lignes: vide.lignes.map(l => ({ ...l, retire: true })) })).toBeNull();
  });
});

describe("maximum de critères (G7-019)", () => {
  it("se lit avant d'être atteint, et une étude plus longue dit combien retirer", () => {
    const lignes = (n: number, retires = 0) => Array.from({ length: n }, (_, i) => ({ retire: i < retires }));
    expect([placeRestante(lignes(3), 20), placeRestante(lignes(20), 20), placeRestante(lignes(22), 20), placeRestante(lignes(22, 2), 20)]).toEqual([17, 0, -2, 0]);
    const m = MComparaison.criteres;
    expect(phraseMaximum(m, 20, 17)).toBe("20 critères au plus.");
    expect(phraseMaximum(m, 20, 0)).toBe("20 critères au plus. Retirez-en un pour en ajouter un autre.");
    expect(phraseMaximum(m, 20, -2)).toBe("22 critères, pour 20 au plus. Tous restent lisibles. Pour enregistrer une modification, retirez-en 2.");
    const c = MComparaison.contraintes;
    expect([5, 0, -1].map((place) => phraseMaximum(c, 20, place))).toEqual(["20 contraintes au plus.",
      "20 contraintes au plus. Retirez-en une pour en ajouter une autre.",
      "21 contraintes, pour 20 au plus. Toutes restent lisibles. Pour enregistrer une modification, retirez-en 1."]);
  });
});
