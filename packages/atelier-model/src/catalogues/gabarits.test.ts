import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DOMAINES_CATALOGUE, ENTETES_CATALOGUE, FICHIER_GABARIT, modeleCatalogueVide } from "./gabarits.js";
import { validerCatalogueCsv } from "./csv-source.js";

const racine = new URL("../../../../docs/atelier/catalogues/gabarits/", import.meta.url);

describe("O60 · modèles vides des catalogues sourcés", () => {
  it.each(DOMAINES_CATALOGUE)("%s : même en-tête que le gabarit du dépôt, aucune valeur", (d) => {
    const depot = readFileSync(new URL(FICHIER_GABARIT[d], racine), "utf8").trim();
    expect(modeleCatalogueVide(d).trim()).toBe(depot);
    expect(modeleCatalogueVide(d).trim().split("\n")).toHaveLength(1);
    const r = validerCatalogueCsv(modeleCatalogueVide(d));
    expect(r.retenues).toHaveLength(0);
    expect(r.colonnes).toEqual([...ENTETES_CATALOGUE[d]]);
  });
  it("refus détaillés : écarts par cellule et cellules lues", () => {
    const r = validerCatalogueCsv("designation;hauteur_mm;source;edition;page\nHEA 1;abc;Doc;;p. 2\nHEA 2;3\n");
    expect(r.refus[0]).toMatchObject({ ligne: 2, ecarts: [{ nature: "pas-un-nombre", colonne: "hauteur_mm", brut: "abc" }, { nature: "vide", colonne: "edition" }], cellules: ["HEA 1", "abc", "Doc", "", "p. 2"] });
    expect(r.refus[1]).toMatchObject({ ligne: 3, ecarts: [{ nature: "cellules", trouvees: 2, attendues: 5 }] });
  });
});
