import type { ErreurDynamique, LigneTableauDynamique } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { resultatRegle } from "./tableau-dynamique";

const a = { unite: "m" as const, separateur: "," as const };
const dire = (attribut: LigneTableauDynamique["attribut"], resultats: (number | string)[], erreurs: ErreurDynamique[] = []) => resultatRegle({ attribut, resultats, erreurs }, a).replace(/[\u00a0\u202f]/g, " ");
const refus: ErreurDynamique = { ou: "Tablette.Copies", cle: "copies", args: {}, message: "" };

describe("DC-2 : résultat d'une règle", () => {
  it("« Copies » dit que l'original n'est pas compté, sauf si le nombre est refusé", () => {
    expect(dire("Copies", [5])).toBe("5 en plus de l'original");
    expect(dire("Copies", [0])).toBe("Aucune en plus de l'original");
    expect(dire("Copies", [2.5], [refus])).toBe("2,5");
  });
  it("une valeur par exemplaire : la valeur commune, ou l'étendue", () => {
    expect(dire("LenX", [1, 1, 1])).toBe("1,00 m");
    expect(dire("Z", [0, 0.89, 1.78])).toBe("0,00 m à 1,78 m");
    expect(dire("RotZ", [90])).toBe("90 °");
    expect(dire("Hidden", [0, 0])).toBe("Non");
    expect(dire("Hidden", [0, 1])).toBe("Non, Oui");
    expect(dire("Material", ["Chêne"])).toBe("Chêne");
    expect(dire("X", ["0,5"])).toBe("0,50 m");
  });
  it("sans résultat : « Non évalué », jamais zéro", () => {
    expect(dire("X", [])).toBe("Non évalué");
    expect(dire("Copies", [], [refus])).toBe("Non évalué");
  });
});
