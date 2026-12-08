import { expect, it } from "vitest";
import { constituerReferenceSite } from "./reference-site.js";
import { assemblerLectureSite } from "./site.js";
import { CatalogueGlobeSchema, lireReferenceSiteCompatible, reduireReferenceSite } from "./reference-etude.js";

const date = new Date("2026-01-01T10:00:00Z");
const lecture = constituerReferenceSite(assemblerLectureSite({
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 0, lat: 1 } },
  maintenant: date, unites: null, fiche: null, prix: null, terrain: null, services: null,
}), [], date);
const revision = { id: "a", revision: "v1" };
const contour = [[0,0],[4,0],[4,4],[0,4],[0,0]];
const trou = [[1,1],[1,2],[2,2],[2,1],[1,1]];
const autre = [[6,0],[7,0],[7,1],[6,1],[6,0]];
const geometrie = { type: "MultiPolygon", repere: "geographic", coordinates: [[contour,trou],[autre]] };
const perimetre = { ...revision, role: "zone-etude", geometrie, qualification: "declare", source: revision };
const ref = { format: "geodata.reference-site/2", lecture, perimetres: [perimetre] };

it("préserve les trous, les multipolygones et refuse leur perte en /1", () => {
  expect(lireReferenceSiteCompatible(ref)).toEqual(ref);
  expect(() => reduireReferenceSite(ref)).toThrow(/périmètres/);
  expect(reduireReferenceSite({ ...ref, perimetres: [] })).toEqual(lecture);
  expect(reduireReferenceSite(lecture)).toEqual(lecture);
  expect(() => lireReferenceSiteCompatible({ ...lecture, empreinte: "autre" })).toThrow();
});
it("refuse un périmètre dupliqué, un repère ambigu et une ordonnée supplémentaire", () => {
  expect(() => lireReferenceSiteCompatible({ ...ref, perimetres: [perimetre,perimetre] })).toThrow();
  for (const g of [{ ...geometrie, repere: "local" }, { ...geometrie, coordinates: [[contour.map(p => [...p, 42])]] }]) {
    expect(() => lireReferenceSiteCompatible({ ...ref, perimetres: [{ ...perimetre, geometrie: g }] })).toThrow();
  }
});
const notice = { id: "n", paysId: "p", fournisseurId: "f", categories: ["formation","sources"], lien: null, anneeDeclaree: null, derive: false, licenceDeclaree: null };
const catalogue = {
  reference: { format: "studio.globe-catalogue-reference/1", catalogue: revision, geometrieAffichage: revision, dateInstantane: "2026-01-01", attribution: "fixture" },
  sha256Archive: "a".repeat(64), pays: [{ id: "p", nom: "P", marqueur: null }], fournisseurs: [{ id: "f", nom: "F" }], notices: [notice],
};
it("conserve chevauchements et valeurs inconnues du catalogue", () => {
  expect(CatalogueGlobeSchema.parse(catalogue)).toEqual(catalogue);
});
it("refuse doublons, références orphelines, URL actives et marqueurs hors limites", () => {
  for (const diff of [
    { notices: [notice,notice] }, { notices: [{ ...notice, fournisseurId:"absent" }] },
    { notices: [{ ...notice, lien:"javascript:alert(1)" }] }, { pays: [{ id:"p",nom:"P",marqueur:[0,95] }] },
  ]) expect(CatalogueGlobeSchema.safeParse({ ...catalogue, ...diff }).success).toBe(false);
});
