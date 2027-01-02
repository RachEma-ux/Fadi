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

it("X-272 : les altitudes retirées sont dites, sans être gardées", () => {
  const haute = { type: "Polygon", coordinates: [geometrie.coordinates[0]!.map(p => [...p, 120])] };
  const lue = lireDemandePublication({ empriseCouverte: { geometrie: haute, base } });
  expect(lue).toMatchObject({ ok: true, emprise: { geojson: JSON.stringify(geometrie) }, avertissements: [expect.stringMatching(/^Altitudes présentes/)] });
  expect(lireDemandePublication({ empriseCouverte: { geometrie, base } })).not.toHaveProperty("avertissements");
});

it("X-164 : 10 000 sommets avec toutes leurs décimales passent, un de plus ou un corps trop lourd est refusé", () => {
  const contour = (n: number) => {
    const a = Array.from({ length: n - 1 }, (_, i) => [-7 + Math.cos(2 * Math.PI * i / (n - 1)) / 3, 33 + Math.sin(2 * Math.PI * i / (n - 1)) / 3, 1234.56789012345]);
    return { type: "Polygon", coordinates: [[...a, a[0]!]] };
  };
  const lire = (g: unknown) => lireDemandePublication({ empriseCouverte: { geometrie: g, base } });
  const plein = contour(10_000);
  expect(JSON.stringify(plein).length).toBeGreaterThan(256 * 1024);
  expect(lire(plein).ok).toBe(true);
  expect(lire(contour(10_001))).toMatchObject({ ok: false, message: expect.stringMatching(/10001 sommets/) });
  expect(lire({ ...geometrie, note: "x".repeat(1_000_000) })).toMatchObject({ ok: false, message: "Emprise couverte trop lourde : 1 Mo au plus." });
});
