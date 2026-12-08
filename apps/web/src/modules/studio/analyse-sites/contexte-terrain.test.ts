import { expect, it, afterEach, vi } from "vitest";
import { retenirPerimetre, referencePerimetre, demanderProfil, lirePerimetre, profilQualifie, surfacesParcelle, type ProfilTerrain, type ZoneEtude } from "./contexte-terrain";

const contour = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
const trou = [[1, 1], [2, 1], [2, 2], [1, 1]];
const ile = [[6, 0], [7, 0], [7, 1], [6, 0]];
const zone: ZoneEtude = { id: "z", revision: 7, nom: "Z", crs: "EPSG:4326", nature: "zone", provenance: "dessin",
  geometrie: { type: "MultiPolygon", coordinates: [[contour, trou], [ile]] }, aireM2: 123 };

it("conserve les composants, le trou, le repère, la révision et la surface serveur", () => {
  const p = lirePerimetre(zone, "contexte")!;
  expect(p.geometrie).toEqual({ ...zone.geometrie, repere: "geographic" });
  expect(p.source).toEqual({ id: "z", revision: "7" });
  expect(p.role).toBe("contexte");
  expect(p.surfaceMesureeM2).toBe(123);
  expect(lirePerimetre({ ...zone, aireM2: null }, "comparaison")?.surfaceMesureeM2).toBeNull();
});
it("refuse un repère incompatible, un anneau ouvert et une annotation", () => {
  expect(lirePerimetre({ ...zone, crs: "EPSG:3857" }, "zone-etude")).toBeNull();
  expect(lirePerimetre({ ...zone, geometrie: { type: "Polygon", coordinates: [contour.slice(1)] } }, "zone-etude")).toBeNull();
  expect(lirePerimetre({ ...zone, nature: "annotation" }, "zone-etude")).toBeNull();
});
it("distingue la valeur de référence, la surface plane et une mesure non disponible", () => {
  const p = { vertices: [[0, 0], [20, 0], [20, 10], [0, 10]] as [number, number][], vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: 180, parcelNumber: "", commune: "", sourceFile: "fixture" };
  expect(surfacesParcelle(p)).toMatchObject({ referenceM2: 180, mesureeM2: 200 });
  expect(surfacesParcelle({ ...p, officialArea: null })).toMatchObject({ referenceM2: null, mesureeM2: 200 });
  expect(surfacesParcelle({ ...p, units: "deg" }).mesureeM2).toBeNull();
  expect(surfacesParcelle({ ...p, crs: "EPSG:4326" }).mesureeM2).toBeNull();
  expect(surfacesParcelle({ ...p, crs: "" }).mesureeM2).toBeNull();
});
const source = (versionId: string, code: string): ProfilTerrain["sources"][number] => ({
  versionId, titre: versionId, attribution: "fixture", pas: { metres: 10 },
  referenceVerticale: { statut: "declaree", code, libelle: code, source: "fixture", origine: "documentation" },
});
it("ne relie ni lacunes ni références verticales incompatibles, garde une altitude nulle", () => {
  const entrees = [[0, "a"], [1, "a"], [null, null], [2, "a"], [4, "b"], [6, "absent"]] as const;
  const p = { points: entrees.map(([altitude, source], i) => ({ altitude, source, chainage: i * 10, interpolee: i === 1 })),
    sources: [source("a", "D1"), source("b", "D2")], referencesEcartees: [], chainage: "m" };
  const valeurs = profilQualifie(p);
  expect(valeurs.map(v => v.altitude)).toEqual([0, 1, null, 2, 4, null]);
  expect(valeurs.map(v => v.pente)).toEqual([null, 10, null, null, null, null]);
  expect(valeurs[1]?.interpolee).toBe(true);
  expect(profilQualifie({ ...p, sources: [{ ...source("a", "D1"), referenceVerticale: { statut: "non-declaree", indice: null } }] }).map(v => v.pente)).toEqual(Array(6).fill(null));
});
afterEach(() => vi.unstubAllGlobals());
it("interroge le service de profil MNT avec la coupe et le signal de l’appelant", async () => {
  const serveur = vi.fn().mockResolvedValue(Response.json({ points: [], sources: [], chainage: "m", referencesEcartees: [] }));
  vi.stubGlobal("fetch", serveur);
  const signal = new AbortController().signal;
  await demanderProfil([[2, 45], [2.1, 45]], 8, signal);
  expect(serveur).toHaveBeenCalledWith("/geodata/api/terrain/profil", expect.objectContaining({ signal, method: "POST", credentials: "include", body: JSON.stringify({ ligne: [[2, 45], [2.1, 45]], pas: 8, produit: "MNT" }) }));
});

it("restaure la révision de chaque rôle et préserve les autres références", () => {
  const autre = { id: "registre", titre: "Source", empreinte: "abc" };
  const un = retenirPerimetre([autre], "zone-etude", zone);
  const deux = retenirPerimetre(un, "contexte", { ...zone, id: "b" });
  const trois = retenirPerimetre(deux, "zone-etude", { ...zone, revision: 8 });
  expect(referencePerimetre(trois, "zone-etude")).toEqual({ id: "z", revision: 8 });
  expect(referencePerimetre(trois, "contexte")).toEqual({ id: "b", revision: 7 });
  expect(trois).toContainEqual(autre);
  expect(trois).toHaveLength(3);
  expect(referencePerimetre([{ ...un[1]!, empreinte: "bad" }], "zone-etude")).toBeNull();
});
