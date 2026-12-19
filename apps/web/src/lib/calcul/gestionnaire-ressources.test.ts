/**
 * Gestionnaire de ressources neutre (ADR-COMPUTE-01, lot B4, C05) avec un catalogue injecté minimal : un catalogue
 * incohérent (moteur d'un outil absent de `ids`) est refusé par une erreur typée AVANT toute mutation, l'outil précédent
 * reste actif avec ses moteurs (revue de Codex D sur #770).
 */
import { describe, expect, it } from "vitest";
import { ErreurMoteur, GestionnaireRessources, type CatalogueMoteurs } from "./gestionnaire-ressources";

type Id = "a" | "b";
const catalogue: CatalogueMoteurs<Id> = {
  ids: ["a", "b"],
  fermeture: (ids) => [...ids],
  // L'outil « second » désigne un moteur que le catalogue ne déclare pas (catalogue valide au typage par conversion).
  deOutil: (outil) => (outil === "premier" ? ["a"] : outil === "second" ? (["a", "fantome"] as Id[]) : null),
};

describe("gestionnaire neutre, catalogue incohérent", () => {
  it("refuse un moteur absent du catalogue sans désactiver l'outil précédent", async () => {
    const g = new GestionnaireRessources<Id>({ catalogue, chargeurs: {}, dejaCharges: ["a", "b"], maintenant: () => 0 });
    await g.activerOutil("premier", "barre");
    expect(g.lire("a").usages).toEqual(["outil:premier"]);

    const err = await g.activerOutil("second", "barre").then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(ErreurMoteur);
    expect((err as ErreurMoteur).code).toBe("inconnu");
    expect((err as ErreurMoteur).moteur).toBe("fantome");
    expect(g.etatActivation()).toMatchObject({ outil: "second", phase: "erreur", erreur: "inconnu" });
    // Aucune mutation : le premier outil reste le courant, son moteur reste utilisé.
    expect(g.outilCourant).toBe("premier");
    expect(g.lire("a").usages).toEqual(["outil:premier"]);
  });
});
