import { describe, expect, it, vi } from "vitest";
import { calculerMatriceDisponibilite, droitsComplets, type DemandePlan } from "@parcours/geodata-model";
import { evaluerEnBase } from "./acquisitions/plans.js";
import { lireDisponibilite } from "./disponibilite.js";
import type { Executeur } from "./archive-fichiers.js";
import { lireEligibiliteFournisseur, verifierCouvertureFournisseur } from "./fournisseurs.js";

vi.mock("./disponibilite.js", () => ({ lireDisponibilite: vi.fn() }));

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

  it.each([
    { libelle: "offre retirée du catalogue", catalogue: [], preferences: [] },
    { libelle: "préférence suspendue", catalogue: categories, preferences: [] },
    { libelle: "type désélectionné", catalogue: categories, preferences: [{ fournisseur: "fournisseur-essai", types: [] }] },
  ])("refuse la réévaluation d’un plan déjà lié après $libelle", async ({ catalogue, preferences }) => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ categories: catalogue }] })
      .mockResolvedValueOnce({ rows: preferences });
    const verdict = await evaluerEnBase({ query } as Executeur, demande, () => ({
      trouvee: false, versionRef: null, methode: null, droits: {}, empreinteFiche: null,
      adresse: null, declarationTerrain: null, fichiersLivres: [],
    }), { id: "espace-essai", exige: true });
    expect(verdict.admissible).toBe(false);
    expect(verdict.motifs).toContain("preference-fournisseur");
    expect(verdict.espaceFournisseurId).toBe("espace-essai");
  });

  it.each([
    { telechargement: "inconnu", couverture: true, motif: "droit:telechargement" },
    { telechargement: "autorise", couverture: false, motif: "couverture-fournisseur" },
  ] as const)("SU-5 refuse un type actif avec le motif $motif", async ({ telechargement, couverture, motif }) => {
    const droits = droitsComplets({ consultation: "autorise", stockage: "autorise", commercial: "autorise", telechargement });
    const versionRef = "fiche-qualifiee:fiche-essai@" + "a".repeat(64);
    const conditions = {
      id: demande.sourceId, droits, activation_id: "act-essai", version_ref: versionRef, activation_droits: droits,
      qualite_evaluee: true, activation_cible_type: demande.cible.type, activation_cible_fiche: demande.cible.fiche,
    };
    const query = vi.fn().mockResolvedValueOnce({ rows: [conditions] }).mockResolvedValueOnce({ rows: [{ categories }] })
      .mockResolvedValueOnce({ rows: [{ fournisseur: "fournisseur-essai", types: ["type-essai"] }] });
    const matrice = calculerMatriceDisponibilite({
      territoire: { pays: "ZZ", nom: "Territoire de test", code: null, rang: null },
      domaines: [], familles: [], sousFamilles: [], liens: [], sources: [], liensFiches: [], territoiresDeclares: [],
      publications: [{
        fiche: demande.cible.fiche, versionId: "v-test", coucheId: "c-test", titre: "Jeu de test", producteur: "Test", libelleVersion: "Essai",
        millesime: null, licence: "Test", attribution: "Test", droits, qualification: "qualifiee", raster: false,
        objetsDansTerritoire: couverture, empriseIntersecte: true,
      }],
    });
    vi.mocked(lireDisponibilite).mockResolvedValueOnce({ etat: "pret", matrice, correspondances: null, emprises: {} });
    const ex = { query } as Executeur;
    const verdict = await evaluerEnBase(ex, { ...demande, pays: "ZZ" }, () => ({
      trouvee: true, versionRef, methode: "livree", droits, empreinteFiche: "a".repeat(64),
      adresse: null, declarationTerrain: null, fichiersLivres: [],
    }), { id: "espace-essai", exige: true });
    expect(verdict).toMatchObject({ admissible: false, motifs: [motif], espaceFournisseurId: "espace-essai" });
    expect(lireDisponibilite).toHaveBeenLastCalledWith(ex, { pays: "ZZ", rang: null, code: null }, false);
    expect(query.mock.calls.every(([sql]) => /^SELECT/.test(sql))).toBe(true);
  });
});
