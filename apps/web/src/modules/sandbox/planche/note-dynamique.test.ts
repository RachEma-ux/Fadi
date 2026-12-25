import type { ErreurDynamique } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { noteDynamique, phraseDynamique } from "./note-dynamique";
import { afficherValeur, saisieOption } from "./panneau-dynamique";

const reprise: ErreurDynamique = { ou: "Étagère", cle: "taille-reprise", args: { valeur: "6,00 m" }, message: "" };

describe("notes des composants dynamiques", () => {
  it("la valeur ne se sépare pas de son unité", () => {
    expect(phraseDynamique(reprise)).toBe("Taille affichée reprise : 6,00\u00a0m.");
    expect(phraseDynamique({ ...reprise, args: { valeur: "6,00 m × 300 mm" } }, true)).toContain("6,00\u00a0m × 300\u00a0mm.");
  });
  it("une erreur passe devant une taille reprise", () => {
    expect(noteDynamique([reprise, { ou: "A", cle: "division", args: {}, message: "" }])).toBe("Division par zéro.");
    expect(noteDynamique([])).toBeNull();
  });
});

describe("longueurs des options selon la langue", () => {
  const p = { nom: "LenX", valeur: "2 m", option: { libelle: "Largeur" } };
  it("s'affichent avec le séparateur de l'écran et se saisissent avec l'un ou l'autre", () => {
    const [fr, en] = [{ unite: "m" as const, separateur: "," as const }, { unite: "m" as const, separateur: "." as const }];
    expect(afficherValeur(p, 6, fr)).toBe("6,00 m");
    expect(afficherValeur(p, 6, en)).toBe("6.00 m");
    for (const a of [fr, en]) expect([saisieOption(p, "2.5", a), saisieOption(p, "2,5 m", a)]).toEqual(Array(2).fill(saisieOption(p, a.separateur === "," ? "2,5" : "2.5", a)));
  });
});
