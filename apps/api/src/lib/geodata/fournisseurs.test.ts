import { describe, expect, it, vi } from "vitest";
import type { DemandePlan } from "@parcours/geodata-model";
import type { Executeur } from "./archive-fichiers.js";
import { lireEligibiliteFournisseur, verifierCouvertureFournisseur } from "./fournisseurs.js";

const demande: DemandePlan = {
  sourceId: "source-essai", cible: { type: "fiche-qualifiee", fiche: "fiche-essai" }, modalite: "permanent",
  usage: "consultation", aLaDemande: false, portee: "commune", versionVisee: null, dureeCacheSecondes: null,
  budget: { octets: 1000, requetes: 1 },
};
const categories = [{ id: "cat", libelle: "Catégorie", fournisseurs: [{ id: "fournisseur-essai", libelle: "Fournisseur",
  types: [{ id: "type-essai", libelle: "Type", jeux: [{ source: demande.sourceId, ...demande.cible }] }],
}] }];

describe("Éligibilité fournisseur pour SU-5", () => {
  it("cherche la préférence dans l’espace demandeur et exige une sélection du type", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ categories }] })
      .mockResolvedValueOnce({ rows: [{ fournisseur: "fournisseur-essai", types: [] }] });
    const ex = { query } as Executeur;
    await expect(lireEligibiliteFournisseur(ex, demande, "espace-essai")).resolves.toEqual({ liee: true, autorisee: false });
    expect(query.mock.calls[1]?.[1]).toEqual(["espace-essai", ["fournisseur-essai"]]);
    expect(query.mock.calls[1]?.[0]).toContain("AND actif");
  });

  it("une source seule ne suffit pas à rattacher un plan à une offre", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ categories }] });
    const ex = { query } as Executeur;
    await expect(lireEligibiliteFournisseur(ex, { ...demande, cible: { ...demande.cible, fiche: "autre-fiche" } }, "espace-essai"))
      .resolves.toEqual({ liee: false, autorisee: false });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("une offre ne prouve aucune couverture sans territoire", async () => {
    const query = vi.fn();
    await expect(verifierCouvertureFournisseur({ query } as Executeur, demande)).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
});
