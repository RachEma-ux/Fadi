import { describe, expect, it } from "vitest";
import { ATTRIBUTS_GLOBE, ContenuCatalogueGlobeSchema } from "@parcours/geodata-model";
import { attributsDuVolet, dateInstantane, exportCatalogue, libelleTheme, voletsDeclares, type Catalogue } from "./catalogue-globe";

const notice = { id: "n", paysId: "P", fournisseurId: "f", categories: [], lien: null, anneeDeclaree: null, derive: null, licenceDeclaree: null };
const catalogue: Catalogue = {
  reference: { format: "studio.globe-catalogue-reference/1", catalogue: { id: "essai", revision: "1" }, geometrieAffichage: null, dateInstantane: "2026-01-02", attribution: "Essai" },
  pays: [{ id: "P", nom: "Pays d’essai", marqueur: null }], fournisseurs: [{ id: "f", nom: "Producteur d’essai" }],
  notices: [{ ...notice, attributs: { batiments: { usage: "declare", hauteur: "derive" }, voirie: {} } }],
};

describe("catalogue du globe", () => {
  it("dit chaque attribut déclaré, dérivé ou non déclaré, sans rien déduire", () => {
    const [n] = ContenuCatalogueGlobeSchema.parse(catalogue).notices;
    expect(voletsDeclares(n!)).toEqual(["batiments"]);
    const lus = attributsDuVolet(n!, "batiments");
    expect(lus).toHaveLength(ATTRIBUTS_GLOBE.batiments.length);
    expect(lus.filter(a => a.etat !== "Non déclaré")).toEqual([{ nom: "Usage", etat: "Déclaré" }, { nom: "Hauteur", etat: "Dérivé" }]);
    expect(attributsDuVolet(notice, "parcelles").every(a => a.etat === "Non déclaré")).toBe(true);
  });

  it("refuse un attribut ou un état inconnu", () => {
    for (const attributs of [{ batiments: { couleur: "declare" } }, { batiments: { usage: "suppose" } }, { mer: {} }]) {
      expect(ContenuCatalogueGlobeSchema.safeParse({ ...catalogue, notices: [{ ...notice, attributs }] }).success).toBe(false);
    }
  });

  it("ne rend jamais la clé technique d'un thème", () => {
    const rangement = [{ libelle: "Altitude et relief", themes: ["relief"] }];
    expect(libelleTheme(rangement, "relief")).toBe("Altitude et relief");
    expect(libelleTheme(rangement, "inconnu")).toBeNull();
    expect(libelleTheme(undefined, "relief")).toBeNull();
  });

  it("exporte la version entière avec sa provenance", () => {
    const { provenance, ...reste } = exportCatalogue({ ...catalogue, sha256Archive: "a".repeat(64), retirees: ["n"] }, new Date("2026-01-03T10:00:00Z"));
    expect(provenance).toEqual({ catalogue: { id: "essai", revision: "1" }, instantaneDu: "2026-01-02", attribution: "Essai", geometrieAffichage: null, sha256Archive: "a".repeat(64) });
    expect(reste).toEqual({ format: "studio05.catalogue-globe-export/1", exporteLe: "2026-01-03T10:00:00.000Z", pays: catalogue.pays, fournisseurs: catalogue.fournisseurs, notices: catalogue.notices, retirees: ["n"] });
    expect(dateInstantane("2026-01-02")).toBe("02.01.2026");
  });
});
