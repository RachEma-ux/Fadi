import { expect, it } from "vitest";
import { lireTransect, lireZone, qualifierProfilTerrain, surfacesParcelle, type ProfilTerrainRecu, type ZoneGeoData } from "./contexte-terrain";
import { lireSituation } from "./situation-etude";

const site: Parameters<typeof surfacesParcelle>[0] = {
  id: "site-a", revision: 4,
  position: { longitude: 1, latitude: 2, source: "Recette", hypothese: false },
  parcelle: {
    vertices: [[1_000_000, 2_000_000], [1_000_020, 2_000_000], [1_000_000, 2_000_020]],
    vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: 180,
    parcelNumber: "", commune: "", sourceFile: "fiche-recette",
  },
};

it("distingue référence cadastrale et mesure du contour qualifié", () => {
  expect(surfacesParcelle(site)).toMatchObject({
    id: "site-a", revision: 4, referenceM2: 180, mesureeM2: 200, crs: "EPSG:26191", source: "fiche-recette",
  });
  expect(surfacesParcelle({ ...site, position: null })).toMatchObject({ referenceM2: 180, mesureeM2: null });
  expect(surfacesParcelle({ ...site, position: { ...site.position!, hypothese: true } }))
    .toMatchObject({ referenceM2: 180, mesureeM2: null });
  expect(surfacesParcelle({ ...site, parcelle: { ...site.parcelle!, units: "deg" } }))
    .toMatchObject({ referenceM2: 180, mesureeM2: null });
  expect(surfacesParcelle({ ...site, parcelle: { ...site.parcelle!, officialArea: null } }))
    .toMatchObject({ referenceM2: null, mesureeM2: 200 });
  expect(surfacesParcelle({ ...site, parcelle: null })).toBeNull();
});

const exterieur = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
const trou = [[1, 1], [1, 2], [2, 2], [2, 1], [1, 1]];
const ile = [[6, 0], [7, 0], [7, 1], [6, 1], [6, 0]];
const zone: ZoneGeoData = {
  id: "zone-a", revision: 7, nom: "Zone de recette", nature: "zone", etat: "active",
  crs: "EPSG:4326", provenance: "dessin", provenanceDetail: "Recette",
  avertissement: "Zone indicative",
  geometrie: { type: "MultiPolygon", coordinates: [[exterieur, trou], [ile]] },
  aireM2: 123,
};

it("représente la zone Situation à la révision retenue avec trous et parties disjointes", () => {
  const situation = lireSituation([{ ...zone, revision: 8 }, zone], { id: zone.id, revision: "7" });
  expect(situation.etat).toBe("prete");
  if (situation.etat !== "prete") throw new Error("Le plan témoin est requis");
  expect(situation.plan.definition).toMatchObject({ zoneId: zone.id, revision: 7, format: "geospatial-zone-plan/1" });
  expect(situation.plan.chemins.map(chemin => chemin.match(/M/g)?.length)).toEqual([2, 1]);
});

it("écarte le contour d’une révision différente ou d’une zone archivée", () => {
  const reference = { id: zone.id, revision: "7" };
  expect(lireSituation([{ ...zone, revision: 8 }], reference)).toEqual({ etat: "reference-indisponible" });
  expect(lireSituation([{ ...zone, etat: "archivee" }], reference)).toEqual({ etat: "reference-indisponible" });
  expect(lireSituation([{ ...zone, id: "autre-zone" }], reference)).toEqual({ etat: "reference-indisponible" });
  expect(lireSituation([{ ...zone, crs: "EPSG:999999" }], reference)).toEqual({ etat: "plan-indisponible" });
});

it("conserve toutes les parties et lit l’aire ellipsoïdale de GeoData", () => {
  const lecture = lireZone(zone, "zone-etude");
  expect(lecture).toMatchObject({
    id: "zone-a", revision: 7, role: "zone-etude", aireEllipsoidaleM2: 123, provenance: "dessin",
  });
  expect(lecture?.geometrie).toEqual({ ...zone.geometrie, repere: "geographic" });
  expect(lireZone({ ...zone, aireM2: null }, "contexte")?.aireEllipsoidaleM2).toBeNull();
  expect(lireZone({ ...zone, crs: "EPSG:999999" }, "comparaison")).toBeNull();
  expect(lireZone({ ...zone, nature: "annotation" }, "zone-etude")).toBeNull();
  expect(lireZone({ ...zone, etat: "archivee" }, "zone-etude")).toBeNull();
  expect(lireZone({ ...zone, geometrie: { type: "Polygon", coordinates: [exterieur.slice(0, -1)] } }, "zone-etude")).toBeNull();
});

it("distingue une coordonnée nulle d'une coordonnée manquante dans le transect WGS 84", () => {
  const form = new FormData();
  for (const [champ, valeur] of Object.entries({ lonA: "0", latA: "0", lonB: "2", latB: "45", pas: "0.05" })) {
    form.set(champ, valeur);
  }
  expect(lireTransect(form)).toEqual({ ligne: [[0, 0], [2, 45]], pas: 0.05 });
  form.set("lonA", "");
  expect(lireTransect(form)).toBeNull();
  form.set("lonA", "181");
  expect(lireTransect(form)).toBeNull();
  form.set("lonA", "1");
  form.set("pas", "0.01");
  expect(lireTransect(form)).toBeNull();
});

type Source = ProfilTerrainRecu["sources"][number];
const source = (versionId: string, code: string | null, produit: Source["produit"] = "MNT"): Source => ({
  versionId, titre: versionId, attribution: "Recette", produit, pas: { metres: 10 },
  referenceVerticale: code === null
    ? { statut: "non-declaree", indice: "Indice non confirmé" }
    : { statut: "declaree", code, libelle: code, origine: "documentation", source: "Recette" },
});
const point = (chainage: number, altitude: number | null, source: string | null, interpolee = false) => ({
  chainage, altitude, source, interpolee, lon: 2, lat: 45,
});

it("conserve zéro, provenance et lacunes et interrompt les pentes hors datum compatible", () => {
  const profil: ProfilTerrainRecu = {
    chainage: "mètres",
    sources: [source("a-v1", "D1"), source("b-v2", "D1"), source("c-v1", "D2"), source("d-v1", null)],
    referencesEcartees: ["version écartée"],
    transitions: [
      { chainage: 20, de: "a-v1", vers: "b-v2" }, { chainage: 30, de: "b-v2", vers: null },
      { chainage: 40, de: null, vers: "b-v2" }, { chainage: 50, de: "b-v2", vers: "c-v1" },
      { chainage: 70, de: "c-v1", vers: "d-v1" },
    ],
    lacunes: [{ debut: 30, fin: 30 }],
    points: [
      point(0, 0, "a-v1"), point(10, 5, "a-v1", true), point(20, 5, "b-v2"),
      point(30, null, null), point(40, -5, "b-v2"), point(50, 3, "c-v1"),
      point(60, 5, "c-v1"), point(70, 5, "d-v1"), point(80, 0, "d-v1"),
    ],
  };
  const lu = qualifierProfilTerrain(profil);
  expect(lu.points.map(p => p.altitude)).toEqual([0, 5, 5, null, -5, 3, 5, 5, 0]);
  expect(lu.points.map(p => p.pente)).toEqual([null, 50, 0, null, null, null, 20, null, null]);
  expect(lu.points[1]).toMatchObject({ interpolee: true, version: { versionId: "a-v1", attribution: "Recette" } });
  expect(lu.points[2]?.version?.versionId).toBe("b-v2");
  expect(lu.transitions).toEqual(profil.transitions);
  expect(lu.lacunes).toEqual(profil.lacunes);
  expect(lu.referencesEcartees).toEqual(profil.referencesEcartees);
});

it("ne donne ni valeur sans source MNT identifiable, ni pente à chaînage répété", () => {
  const lu = qualifierProfilTerrain({
    chainage: "mètres", sources: [source("mnt", "D1"), source("mns", "D1", "MNS")],
    transitions: [], lacunes: [], referencesEcartees: [],
    points: [point(0, 0, "mnt"), point(0, 2, "mnt"), point(10, 3, "absente"), point(20, 8, "mns")],
  });
  expect(lu.points.map(p => p.altitude)).toEqual([0, 2, null, null]);
  expect(lu.points.map(p => p.pente)).toEqual([null, null, null, null]);
});
