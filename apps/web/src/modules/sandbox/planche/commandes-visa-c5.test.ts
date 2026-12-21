import { describe, expect, it } from "vitest";
import { COMMANDES_REFERENCES, disponibiliteReference } from "./commandes-objets";

// Règle d'or (revue Codex de #836) : les deux actions du visa C5 sont des commandes du registre, avec pictogramme,
// raccourci propre sous la porte Échanges et disponibilité motivée.
describe("commandes du visa C5 (056)", () => {
  it("portent un pictogramme et un raccourci distincts", () => {
    const c = ["reperer-ecarts-visa", "piece-visa"].map((id) => COMMANDES_REFERENCES.find((x) => x.id === id));
    expect(c.map((x) => x?.raccourci)).toEqual(["Ctrl+Maj+Espace, Maj+I, J", "Ctrl+Maj+Espace, Maj+I, Q"]);
    expect(c.every((x) => x?.picto)).toBe(true);
    expect(c[0]?.picto).not.toEqual(c[1]?.picto);
  });
  it("exigent une référence maillée relue, puis un repérage à jour pour la pièce", () => {
    const base = { reference: true, chargee: true, lecture: true, maillage: true, pieceVisa: false };
    expect(disponibiliteReference("reperer-ecarts-visa", base)).toEqual({ disponible: true, motif: null });
    expect(disponibiliteReference("reperer-ecarts-visa", { ...base, reference: false }).motif).toBe("planche.references.motif.reference");
    expect(disponibiliteReference("reperer-ecarts-visa", { ...base, maillage: false }).motif).toBe("planche.references.motif.chargee");
    expect(disponibiliteReference("piece-visa", base).motif).toBe("planche.references.motif.piece-visa");
    expect(disponibiliteReference("piece-visa", { ...base, pieceVisa: true })).toEqual({ disponible: true, motif: null });
  });
});
