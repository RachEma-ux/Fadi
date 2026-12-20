import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, type Composition, type CoucheRangeable, type RangementCatalogue } from "@parcours/geodata-model";
import { ajouterCouche, definirFiltre, definirOpacite } from "../composition-ops";
import { groupesComposition } from "./groupes-composition";

const couche = (id: string, source: string, theme: string): CoucheRangeable => ({
  id, titre: id, typeGeometrie: "polygon", version: { source: { id: source, theme } },
});
const a = couche("a", "source-a", "relief"), b = couche("b", "source-b", "relief"), c = couche("c", "source-c", "relief");
const couches = new Map([[a.id, a], [b.id, b], [c.id, c]]);
const rangement: RangementCatalogue = {
  categories: [{ cle: "système-test", libelle: "Groupe du service", themes: ["relief"] }, { cle: "dérogation-test", libelle: "Rangement explicite", themes: [] }],
  affectations: new Map([[b.version.source.id!, "dérogation-test"]]),
};
const style = { mode: "simple", couleur: "#112233" } as const;
let compo: Composition = [a, b, c].reduce((x, k) => ajouterCouche(x, k.id, `v-${k.id}`, style), COMPOSITION_INITIALE as Composition);
compo = definirFiltre(definirOpacite(compo, "a", 0.26), "a", { propriete: "nom", operateur: "egal", valeur: "témoin" });

describe("G05 — classement des couches de la composition", () => {
  it("reprend catégories et affectations réellement chargées sans reclasser la légende ni les versions", () => {
    const avant = structuredClone(compo);
    expect(groupesComposition(compo, couches, rangement)).toEqual([
      { id: "système-test", libelle: "Groupe du service", coucheIds: ["c", "a"] },
      { id: "dérogation-test", libelle: "Rangement explicite", coucheIds: ["b"] },
    ]);
    expect(compo).toEqual(avant);
    expect(compo.couches[0]).toMatchObject({ versionId: "v-a", opacite: 0.26, filtre: { valeur: "témoin" } });
  });
  it("ne déduit pas un groupe du seul titre quand le rangement ou les métadonnées manquent", () => {
    expect(groupesComposition(compo, couches)).toEqual([]);
    expect(groupesComposition(compo, new Map(), rangement)).toEqual([]);
    expect(compo.couches).toHaveLength(3);
  });
});
