import { expect, it } from "vitest";
import { lireDemandePublication } from "./emprise-couverte.js";

const geometrie = { type: "Polygon", coordinates: [[[-9, 30], [-8, 30], [-8, 31], [-9, 30]]] };
const base = "Notice du producteur, page 4";

it("sans déclaration, l'emprise est nulle : rien n'est déduit", () => {
  for (const corps of [undefined, null, {}]) expect(lireDemandePublication(corps)).toEqual({ ok: true, emprise: null });
});

it("lit un polygone ou un multipolygone avec ce qui le fonde", () => {
  const multi = { type: "MultiPolygon", coordinates: [geometrie.coordinates] };
  for (const g of [geometrie, multi]) {
    expect(lireDemandePublication({ empriseCouverte: { geometrie: g, base: `  ${base} ` } }))
      .toEqual({ ok: true, emprise: { geojson: JSON.stringify(g), base } });
  }
});

it.each([
  ["base absente", { empriseCouverte: { geometrie } }, ["empriseCouverte.base"]],
  ["base vide", { empriseCouverte: { geometrie, base: "  " } }, ["empriseCouverte.base"]],
  ["champ inconnu", { emprise: geometrie }, ["emprise"]],
  ["point", { empriseCouverte: { geometrie: { type: "Point", coordinates: [-9, 30] }, base } }, ["empriseCouverte.geometrie"]],
  ["coordonnées projetées", { empriseCouverte: { geometrie: { type: "Polygon", coordinates: [[[3e5, 4e5], [3.1e5, 4e5], [3.1e5, 4.1e5], [3e5, 4e5]]] }, base } }, ["empriseCouverte.geometrie"]],
  ["géométrie absente", { empriseCouverte: { geometrie: null, base } }, ["empriseCouverte.geometrie"]],
])("refuse sans rien corriger : %s", (_cas, corps, champs) => {
  expect(lireDemandePublication(corps)).toMatchObject({ ok: false, champs });
});
