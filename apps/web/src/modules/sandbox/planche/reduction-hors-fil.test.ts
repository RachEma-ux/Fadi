import { describe, expect, it } from "vitest";
import { ErreurHote } from "../../../lib/calcul/hote-worker";
import { issueDepuisErreur } from "./reduction-hors-fil";
import { NATURE_REDUCTION, TRAITEMENTS_REDUCTION } from "./reduction-traitements";

/** Pilote B3 (ADR-COMPUTE-01) : le contrat de la Planche (« fini », « trop long », erreur, annulé = rien) est gardé. */
describe("Réduire le maillage hors du fil principal, sur l'hôte commun des Workers", () => {
  it("issues : annulée ou remplacée → rien ; délai → trop long ; plantage ou calcul → erreur avec son message", () => {
    expect(issueDepuisErreur(new ErreurHote("annulee", "a"))).toBeNull();
    expect(issueDepuisErreur(new ErreurHote("remplacee", "r"))).toBeNull();
    expect(issueDepuisErreur(new ErreurHote("delai", "d"))).toEqual({ genre: "trop-long" });
    expect(issueDepuisErreur(new ErreurHote("interrompu", "Worker interrompu"))).toEqual({ genre: "erreur", message: "Worker interrompu" });
    expect(issueDepuisErreur(new Error("calcul impossible"))).toEqual({ genre: "erreur", message: "calcul impossible" });
  });

  it("la table de traitements ne porte que la réduction, sous une nature stable", () => {
    expect(Object.keys(TRAITEMENTS_REDUCTION)).toEqual([NATURE_REDUCTION]);
  });
});
