import type { Comportement, ComposantDynamique } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { type SaisieComportement, avecUnite, direValeur, lireFiche, phraseCarte, phraseEffet, resumeComportements, saisieDe } from "./comportements-dynamiques";

const a = { unite: "m" as const, separateur: "," as const };
const dyn: ComposantDynamique = { parametres: [
  { nom: "Hauteur", valeur: "1.8 m", option: { libelle: "Hauteur" } },
  { nom: "Porte", valeur: "oui", option: { libelle: "Porte", choix: [{ libelle: "Avec", valeur: "oui" }, { libelle: "Sans", valeur: "non" }] } },
], regles: [] };
const propre = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, " ");
const fiche = (x: Partial<SaisieComportement>) => lireFiche({ ...saisieDe(null, "repeter", a), ...x }, null, a);
const repeter: Comportement = { type: "repeter", objet: "o1", direction: "Z", longueur: "Hauteur", ecart: 0.4, debut: null, fin: 0.02 };

describe("DC-3 : fiches des comportements", () => {
  it("une fiche neuve est vide et nomme ce qui manque", () => {
    expect(fiche({})).toEqual({ motif: "Il manque : Objet, Direction, Sur la longueur de, Écart maximal." });
    expect(fiche({ genre: "montrer", objet: "o1" })).toEqual({ motif: "Il manque : Selon, Se montre quand la valeur est." });
    expect(fiche({ genre: "clic", parametre: "Porte", valeurs: ['"oui"', ""] })).toEqual({ motif: "Il manque : Seconde valeur." });
  });
  it("un retrait vide ou nul n'est pas compté ; une saisie fausse est dite", () => {
    const base = { objet: "o1", direction: "Z" as const, parametre: "Hauteur" };
    expect(fiche({ ...base, ecart: "40 cm", debut: "", fin: "0,02" })).toEqual({ c: repeter });
    expect(fiche({ ...base, ecart: "0.4", debut: "0", fin: "0,02 m" })).toEqual({ c: repeter });
    expect(fiche({ ...base, ecart: "abc" })).toEqual({ motif: "Écart maximal : cette longueur n'est pas lisible." });
    expect(fiche({ ...base, ecart: "0" })).toEqual({ motif: "Écart maximal : plus grand que zéro." });
    expect(fiche({ ...base, ecart: "0,4", debut: "-0,1" })).toEqual({ motif: "Retrait au début : jamais négatif." });
    expect(fiche({ genre: "clic", parametre: "Porte", valeurs: ['"oui"', '"oui"'] })).toEqual({ motif: "Les deux valeurs sont les mêmes." });
  });
  it("un nombre nu prend l'unité du projet en quittant le champ, et se lit pareil", () => {
    expect(["0,4", " 0.3556 ", "20 cm", "", "abc"].map((x) => avecUnite(x, a))).toEqual(["0,4 m", "0.3556 m", "20 cm", "", "abc"]);
    expect(avecUnite("40", { ...a, unite: "cm" })).toBe("40 cm");
    const base = { objet: "o1", direction: "Z" as const, parametre: "Hauteur", fin: "0,02" };
    for (const [x, b] of [["0,4", a], ["40", { ...a, unite: "cm" as const }]] as const) {
      expect(lireFiche({ ...saisieDe(null, "repeter", b), ...base, fin: "2 cm", ecart: avecUnite(x, b) }, null, b)).toEqual({ c: repeter });
    }
  });
  it("rouvrir puis valider sans rien changer garde les longueurs exactes", () => {
    const fin: Comportement = { ...repeter, ecart: 0.3556, fin: 0.0184 };
    expect(lireFiche(saisieDe(fin, "repeter", a), fin, a)).toEqual({ c: fin });
  });
  it("cartes, effet et résumé disent la règle et ce que le moteur en fait", () => {
    const effet = { type: "repeter" as const, exemplaires: 6, pas: 0.356, ensuite: { longueur: 2.02, exemplaires: 7 }, erreurs: [] };
    const contexte = { dyn, affichage: a };
    expect(propre(phraseCarte(repeter, effet, contexte))).toBe("Sur Hauteur, tous les 0,40 m au plus : 6 exemplaires, tous les 0,36 m.");
    const montrer: Comportement = { type: "montrer", objet: "o2", parametre: "Porte", valeur: "oui" }, clic: Comportement = { type: "clic", parametre: "Porte", valeurs: ["oui", "non"] };
    expect(phraseCarte(montrer, { type: "montrer", visible: true, erreurs: [] }, contexte)).toBe("Quand Porte est « Avec ».");
    expect(phraseCarte(clic, { type: "clic", valeurs: ["non", "oui"], erreurs: [] }, contexte)).toBe("Porte passe de « Avec » à « Sans », puis revient.");
    expect(phraseEffet(clic, { type: "clic", valeurs: ["non", "oui"], erreurs: [] }, contexte)).toBe("Au prochain clic, Porte passe à « Sans », puis à « Avec ».");
    expect(resumeComportements([repeter, montrer, clic], dyn)).toBe("Se répète · se montre selon Porte · réagit au clic");
    expect(resumeComportements([{ type: "formule", genre: "montrer", objet: "o2", formule: "0" }], dyn)).toBe("Se montre selon une formule");
    expect(resumeComportements([], dyn)).toBe("Aucun");
    expect(propre(direValeur(dyn.parametres[0], 2.4, a))).toBe("2,40 m");
  });
});
