import { describe, expect, it } from "vitest";
import { lireLimiteProjet } from "./limite-projet";

const limite = { valeurM2: 450, documentNom: "Règlement fictif.pdf", reference: "Article 7", dateDocument: null, etudeNom: "Étude de recette", publication: "12", publieLe: "2026-12-20T10:00:00Z" };

describe("limite d'emprise retenue par le projet", () => {
  it("rend la limite attestée avec son document, son étude et sa publication", () => {
    expect(lireLimiteProjet({ etat: "attestee", limite })).toEqual({ etat: "attestee", maximum: 450, document: "Règlement fictif.pdf", reference: "Article 7", etude: "Étude de recette", publication: "12" });
  });
  it("ne rend que le motif quand rien n'est attesté, même si une valeur arrive", () => {
    for (const etat of ["aucune", "declaree", "retiree", "archivee", "modifiee"]) expect(lireLimiteProjet({ etat, limite })).toEqual({ etat, precedente: null });
  });
  it("nomme la limite précédente sans en rendre la valeur", () => {
    const precedente = { etudeNom: "Étude d'avant", publication: "8", publieLe: "2026-12-01T10:00:00Z", reprenable: true };
    expect(lireLimiteProjet({ etat: "retiree", limite: null, precedente })).toEqual({ etat: "retiree", precedente: { etude: "Étude d'avant", publication: "8", reprenable: true } });
    expect(lireLimiteProjet({ etat: "retiree", limite: null, precedente: { ...precedente, publication: "" } })).toEqual({ etat: "retiree", precedente: null });
  });
  it("refuse une réponse mal formée", () => {
    for (const faux of [null, { etat: "attestee", limite: null }, { etat: "attestee", limite: { ...limite, valeurM2: "450" } }, { etat: "attestee", limite: { ...limite, documentNom: "" } }, { etat: "autre" }]) {
      expect(() => lireLimiteProjet(faux)).toThrow();
    }
  });
});
