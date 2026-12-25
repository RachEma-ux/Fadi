import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PosteEconomique, ScenarioEconomique, Sensibilite, ValeurEconomique } from "@parcours/domain-model";
import {
  avecPlage, ecartCouverture, libelleValeur, motifRefus, origineAffichee, plageDeSaisie, sansPlagesOrphelines, saisieDePlage,
  valeursVariables,
} from "./comparaison";
import dicoEn from "../../../../lib/i18n/en.json";
import { definirTraducteurInterface } from "../../../../lib/i18n";
import { Traducteur } from "../../../../lib/i18n/traduire";

// D-163 : l'anglais des gabarits chiffrés vient de en.json, chargé au démarrage de l'interface (`demarrerLangue`).
beforeAll(() => definirTraducteurInterface(new Traducteur(dicoEn as Record<string, string>)));
afterAll(() => definirTraducteurInterface(null));

// Valeurs artificielles de test (devise de test ISO XTS) : aucune n'est un prix ou un ratio réel.
const hyp = (valeur: number, unite: string): ValeurEconomique => ({ etat: "hypothese", valeur, unite, justification: "Test", auteur: "recette" });
const unitaire = (id: string): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement", couverture: { relation: "autonome" },
  valorisation: { mode: "unitaire", quantite: hyp(1200, "m2"), prixUnitaire: hyp(2000, "XTS/m2") },
});
const manquant = (id: string): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement", couverture: { relation: "autonome" },
  valorisation: { mode: "forfait", montant: { etat: "manquante", motif: "devis non reçu" } },
});
const scenario = (id: string, postes: PosteEconomique[]): ScenarioEconomique => ({ id, nom: id, revision: 1, programme: null, postes, hypotheses: [] });
const plage = (extra: Partial<Sensibilite> = {}): Sensibilite => ({
  scenario: "A", poste: "p1", valeur: "prixUnitaire", unite: "XTS/m2", basse: 1800, haute: 2200, justification: "Écart entre deux devis", auteur: "recette", ...extra,
});
const fr = (n: number) => new Intl.NumberFormat("fr-FR").format(n).replace(/\u202f/g, " ");
const en = (n: number) => new Intl.NumberFormat("en-GB").format(n);

describe("onglet Comparer (ECO-L06)", () => {
  it("liste les valeurs numériques et garde visible une plage posée sur une valeur devenue manquante", () => {
    const scenarios = [scenario("A", [unitaire("p1"), manquant("p2")])];
    expect(valeursVariables(scenarios, []).map((v) => [v.poste, v.valeur, v.actuelle])).toEqual([["p1", "quantite", 1200], ["p1", "prixUnitaire", 2000]]);
    const avec = valeursVariables(scenarios, [plage({ poste: "p2", valeur: "montant" })]);
    expect(avec.at(-1)).toMatchObject({ poste: "p2", valeur: "montant", actuelle: null });
  });

  it("lit la saisie d'une plage : vide, bornes absentes, justification exigée", () => {
    const cible = { scenario: "A", poste: "p1", valeur: "prixUnitaire" as const, unite: "XTS/m2" };
    expect(plageDeSaisie({ basse: "", haute: "", justification: "" }, cible)).toEqual({ etat: "vide" });
    expect(plageDeSaisie({ basse: "1800", haute: "", justification: "x" }, cible)).toEqual({ etat: "incomplete", motif: "Saisissez les deux bornes en nombres." });
    expect(plageDeSaisie({ basse: "1800", haute: "2200", justification: " " }, cible)).toEqual({ etat: "incomplete", motif: "Justifiez la plage, comme toute hypothèse." });
    expect(plageDeSaisie({ basse: "1800,5", haute: "2200", justification: "Devis" }, cible))
      .toEqual({ etat: "saisie", plage: { ...cible, basse: 1800.5, haute: 2200, justification: "Devis", auteur: "compte-connecte" } });
    expect(saisieDePlage(plage())).toEqual({ basse: "1800", haute: "2200", justification: "Écart entre deux devis" });
  });

  it("remplace ou retire la plage d'une seule valeur ; retire celles dont la valeur a disparu", () => {
    const liste = [plage(), plage({ valeur: "quantite", unite: "m2", basse: 1000, haute: 1300 })];
    expect(avecPlage(liste, plage(), null)).toEqual([liste[1]]);
    expect(avecPlage(liste, plage(), plage({ basse: 1900 }))).toEqual([liste[1], plage({ basse: 1900 })]);
    expect(sansPlagesOrphelines([scenario("A", [manquant("p1")])], liste)).toEqual([]);
    expect(sansPlagesOrphelines([scenario("A", [unitaire("p1")])], liste)).toEqual(liste);
  });

  it("rend les origines et le refus hors bornes dans la langue, sans traduire le nombre", () => {
    const o = { code: "quantite" as const, de: { valeur: 1200, unite: "m2" }, a: { valeur: 1080, unite: "m2" } };
    expect(origineAffichee(o, "fr", fr)).toEqual({ texte: "Quantité : de 1 200 à 1 080 m2", chiffre: true });
    expect(origineAffichee(o, "en", en)).toEqual({ texte: "Quantity: from 1,200 to 1,080 m2", chiffre: true });
    expect(origineAffichee({ ...o, a: { valeur: 1, unite: "u" } }, "fr", fr).texte).toBe("Quantité : de 1 200 m2 à 1 u");
    expect(origineAffichee({ code: "non-evalue-des-deux-cotes" }, "fr", fr)).toEqual({ texte: "Montant manquant des deux côtés", chiffre: false });
    expect(motifRefus({ code: "hors-bornes", actuelle: 2000 }, "fr", fr).texte).toBe("La valeur actuelle (2 000) doit être comprise entre les bornes.");
    expect(motifRefus({ code: "unite-differente", declaree: "XTS/m2", actuelle: "XTS/m3" }, "fr", fr).texte)
      .toBe("L’unité de la valeur a changé depuis la déclaration de la plage : de XTS/m2 à XTS/m3. Déclarez de nouvelles bornes.");
    expect(motifRefus({ code: "hors-bornes", actuelle: 2000 }, "en", en).texte).toBe("The current value (2,000) must lie between the bounds.");
    expect(libelleValeur({ scenario: "A", poste: "p1", valeur: "prixUnitaire", cle: "k", libelle: "Travaux", actuelle: 2000, unite: "XTS/m2" }, "A", "fr"))
      .toBe("Prix unitaire de « Travaux » (A)");
    // Revue B #881 : libellé et nom saisis insérés littéralement (aucun motif « $& » interprété).
    expect(libelleValeur({ scenario: "A", poste: "p1", valeur: "prixUnitaire", cle: "k", libelle: "Lot $&", actuelle: 2000, unite: "XTS/m2" }, "B $'", "fr"))
      .toBe("Prix unitaire de « Lot $& » (B $')");
    // Une seule passe : un « {1} » saisi n'est pas remplacé par la valeur suivante.
    expect(libelleValeur({ scenario: "A", poste: "p1", valeur: "prixUnitaire", cle: "k", libelle: "Lot {1}", actuelle: 2000, unite: "XTS/m2" }, "Nord", "fr"))
      .toBe("Prix unitaire de « Lot {1} » (Nord)");
    expect(motifRefus({ code: "unite-differente", declaree: "u {1}", actuelle: "m2" }, "fr", fr).texte)
      .toBe("L’unité de la valeur a changé depuis la déclaration de la plage : de u {1} à m2. Déclarez de nouvelles bornes.");
  });

  it("écrit l'écart de couverture en postes valorisés, ou non comparable", () => {
    expect(ecartCouverture(1)).toBe("+1 poste valorisé");
    expect(ecartCouverture(-2)).toBe("-2 postes valorisés");
    expect(ecartCouverture(0)).toBe("0 poste valorisé");
    expect(ecartCouverture(null)).toBe("non comparable");
  });
});
