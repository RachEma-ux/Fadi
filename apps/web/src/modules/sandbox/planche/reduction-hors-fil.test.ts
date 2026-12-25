import { describe, expect, it } from "vitest";
import { ErreurHote } from "../../../lib/calcul/hote-worker";
import { calculerReduction, issueDepuisErreur } from "./reduction-hors-fil";
import { NATURE_REDUCTION, TRAITEMENTS_REDUCTION } from "./reduction-traitements";

/** Pilote B3 (ADR-COMPUTE-01) : le contrat de la Planche (« fini », « trop long », erreur, annulé = rien) est gardé. */
describe("Réduire le maillage hors du fil principal, sur l'hôte commun des Workers", () => {
  it("issues : annulée ou remplacée → rien ; délai → trop long ; plantage ou calcul → erreur avec son message", () => {
    expect(issueDepuisErreur(new ErreurHote("annulee", "a"))).toBeNull();
    expect(issueDepuisErreur(new ErreurHote("remplacee", "r"))).toBeNull();
    expect(issueDepuisErreur(new ErreurHote("delai", "d"))).toEqual({ genre: "trop-long" });
    // Le motif de l'hôte est dit dans la langue de l'interface (dictionnaire de la Planche), jamais tel quel.
    expect(issueDepuisErreur(new ErreurHote("interrompu", "Worker interrompu"))).toEqual({ genre: "erreur", message: "Calcul interrompu ; il sera relancé à la prochaine demande." });
    expect(issueDepuisErreur(new Error("calcul impossible"))).toEqual({ genre: "erreur", message: "calcul impossible" });
  });

  it("la table de traitements ne porte que la réduction, sous une nature stable", () => {
    expect(Object.keys(TRAITEMENTS_REDUCTION)).toEqual([NATURE_REDUCTION]);
  });

  it("Worker disponible mais impossible à construire : erreur avec le motif, jamais un calcul direct silencieux (revue de Dot)", async () => {
    let creations = 0;
    const calcul = calculerReduction({} as never, "objet", {} as never, 1, 1, {
      workerDisponible: true,
      creer: () => { creations += 1; throw new Error("construction du Worker refusée"); },
    });
    expect(await calcul.issue).toEqual({ genre: "erreur", message: "construction du Worker refusée" });
    expect(creations).toBe(1);
  });

  it("Worker construit : le calcul passe par lui (message posté), pas par le calcul direct", async () => {
    const postes: unknown[] = [];
    const faux = { postMessage: (m: unknown) => postes.push(m), addEventListener: () => undefined, terminate: () => undefined } as unknown as Worker;
    const calcul = calculerReduction({} as never, "objet", {} as never, 1, 1, { workerDisponible: true, creer: () => faux });
    await Promise.resolve();
    expect(postes).toHaveLength(1);
    calcul.annuler();
    expect(await calcul.issue).toBeNull();
  });
});
