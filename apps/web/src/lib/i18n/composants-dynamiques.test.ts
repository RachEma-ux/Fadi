/** (DC-0) Refus et avis des composants dynamiques écrits par le modèle, lus tels que l'outil Échelle les affiche. */
import { describe, expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

describe("composants dynamiques en anglais", () => {
  it("en anglais, les refus de l'outil et ses avis sont traduits en entier", () => {
    const t = new Traducteur(dico as Record<string, string>);
    expect(t.traduire("Opération impossible : Ce geste demande 7261 recalculs, la limite est 2000 : rien n'a été modifié."))
      .toBe("Operation impossible: This action needs 7261 recalculations, the limit is 2000: nothing was changed.");
    expect(t.traduire("Opération impossible : Composants dynamiques emboîtés sur plus de 16 niveaux : rien n'a été modifié."))
      .toBe("Operation impossible: Dynamic components nested more than 16 levels deep: nothing was changed.");
    expect(t.traduire("Opération impossible : Étagère : « LenX » : la valeur doit être comprise entre 1 et 3, par pas de 0.5."))
      .toBe("Operation not possible: Étagère: “LenX”: the value must be between 1 and 3, in steps of 0.5.");
    expect(t.traduire("Opération impossible : Étagère : Un composant se contient lui-même (A → B) : rien n'a été modifié."))
      .toBe("Operation not possible: Étagère: A component contains itself (A → B): nothing was changed.");
    expect(t.traduire("Étagère : étiré sur LenY, pas recalculé : aucune de ses formules ne lit une option LenY."))
      .toBe("Étagère: stretched along LenY, not recalculated: none of its formulas reads a LenY option.");
  });
});
