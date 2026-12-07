import { describe, expect, it } from "vitest";
import { lireFiltresSelectionSource, selectionnerReferencesSource, type FiltresSelectionSource, type ReferenceSelectionSource } from "./selection-croisee.js";

const temoins: ReferenceSelectionSource[] = [
  { id: "S1", producteur: "Fournisseur, témoin", territoireDeclare: "Territoire A", sousFamilles: ["A04.01"], domainesMetier: ["M01"],
    natures: [{ code: "N02", rang: 1, provenance: "témoin A" }, { code: "N07", rang: 2, provenance: "témoin B" }], produitId: "P1" },
  { id: "S2", producteur: "Autre fournisseur", territoireDeclare: "Territoire B", sousFamilles: ["B02.01"], domainesMetier: ["M02"],
    natures: [{ code: "N07", rang: 1, provenance: "témoin C" }], produitId: "P1" },
  { id: "S3", producteur: "Fournisseur, témoin", territoireDeclare: "Territoire A", sousFamilles: ["A04.02"], domainesMetier: ["M01"],
    natures: [{ code: null, rang: 1, provenance: "témoin inconnu" }], produitId: null },
];

const neutres: FiltresSelectionSource = { familles: [], natures: [], fournisseurs: [], territoire: null };
const ids = (filtres: Partial<FiltresSelectionSource>) =>
  selectionnerReferencesSource(temoins, { ...neutres, ...filtres }).references.map((ref) => ref.id);

describe("SRC-0e — sélection des références", () => {
  it("applique OU dans un axe, ET entre les axes, et examine les natures supplémentaires", () => {
    expect(ids({ natures: ["N02", "N07"] })).toEqual(["S1", "S2"]);
    expect(ids({ familles: ["A04", "B02"], natures: ["N07"], fournisseurs: ["Fournisseur, témoin"] })).toEqual(["S1"]);
    expect(ids({ familles: ["M01"], natures: ["N07"] })).toEqual(["S1"]);
    expect(ids({ familles: ["A"], natures: ["N07"] })).toEqual(["S1"]);
  });

  it("laisse les axes vides neutres et ne dépend pas de l’ordre des valeurs", () => {
    expect(ids({})).toEqual(["S1", "S2", "S3"]);
    const natures = ["N02", "N07", "N02"];
    expect(ids({ natures })).toEqual(ids({ natures: [...natures].reverse() }));
  });

  it("renvoie le motif N01 et distingue une nature inconnue", () => {
    const n01 = selectionnerReferencesSource(temoins, { ...neutres, natures: ["N01"] });
    expect(n01.references).toEqual([]);
    expect(n01.motifs).toEqual(["opposabilite_non_attestee"]);
    expect(ids({ natures: ["inconnue"] })).toEqual(["S3"]);
  });

  it("compare uniquement le libellé territorial déclaré et garde les dimensions distinctes", () => {
    expect(ids({ territoire: "territoire a" })).toEqual(["S1", "S3"]);
    expect(ids({ territoire: "Territoire" })).toEqual([]);
    expect(selectionnerReferencesSource([...temoins, temoins[0]!], { ...neutres, natures: ["N07"] }).compteurs).toEqual({
      references: 2, fournisseurs: null, libellesProducteursDeclares: 2, sousFamilles: 2, produits: 1,
    });
    expect(selectionnerReferencesSource(temoins, neutres).compteurs.produits).toBeNull();
  });

  it("laisse les fournisseurs non évalués et compte les libellés documentaires à part", () => {
    const references = [
      { ...temoins[0]!, producteur: "Témoin A / Témoin B" },
      { ...temoins[1]!, producteur: "Témoin B / Témoin A" },
      { ...temoins[2]!, producteur: "Témoin A / Témoin B" },
    ];
    expect(selectionnerReferencesSource(references, neutres).compteurs).toMatchObject({
      references: 3, fournisseurs: null, libellesProducteursDeclares: 2,
    });
    expect(selectionnerReferencesSource(references, { ...neutres, natures: ["N01"] }).compteurs).toMatchObject({
      references: 0, fournisseurs: null, libellesProducteursDeclares: 0,
    });
  });
});

describe("SRC-0e — lecture des filtres", () => {
  it("accepte listes de codes, paramètres répétés et noms de fournisseurs contenant une virgule", () => {
    expect(lireFiltresSelectionSource({
      familles: "A04,M02", natures: ["N02", "N07", "N02"], fournisseurs: ["Fournisseur, témoin", "Autre fournisseur"],
      territoire: " Territoire A ",
    })).toEqual({ ok: true, filtres: {
      familles: ["A04", "M02"], natures: ["N02", "N07"], fournisseurs: ["Fournisseur, témoin", "Autre fournisseur"],
      territoire: "Territoire A",
    } });
  });

  it("signale la clé invalide sans effacer silencieusement un filtre", () => {
    expect(lireFiltresSelectionSource({ natures: "supersource" })).toEqual({ ok: false, champ: "natures" });
    expect(lireFiltresSelectionSource({ territoire: ["A", "B"] })).toEqual({ ok: false, champ: "territoire" });
    expect(lireFiltresSelectionSource({ viewport: "A" })).toEqual({ ok: false, champ: "viewport" });
  });
});
