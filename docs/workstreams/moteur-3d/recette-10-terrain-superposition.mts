/** Mission Dot 10 : recette de qualification, aucun modèle ou site réel modifié. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { admettreSemisGeoData, altitudeTerrain, trianglesTerrain } from "@parcours/atelier-model";
import { impactTerrainSiteCourant, referencerImpactTerrainSite } from "@parcours/sandbox-planche-model";
import { classerObjetIfc, classeurIfc, exporterIfcStructure } from "../../../packages/sandbox-planche-model/src/ifc-structure.ts";
import { lireStep, texteDe } from "../../../packages/sandbox-planche-model/src/ifc-step.ts";
import { modeleVide, creerGroupeDepuisFaces } from "../../../packages/sandbox-planche-model/src/geometrie-libre.ts";
import { viser } from "../../../packages/sandbox-planche-model/src/outils/selection.ts";
import { placerPositionDiagrammeSite } from "../../../packages/sandbox-planche-model/src/repere-diagramme-site.ts";
import {
  depuisDessin,
  construireTerrainSite,
  poserTerrainSite,
  terrainSiteDe,
  altitudeTerrainSite,
  type SourceTerrainLue,
} from "../../../packages/sandbox-planche-model/src/terrain-site.ts";
const geo = { latitude: 33.6, longitude: -7.6, nord: 30 };
const zero = 410,
  vertical = "EPSG:5720";
const source = (versionId: string): SourceTerrainLue => ({
  versionId,
  titre: "Témoin synthétique",
  produit: "MNT",
  pas: { metres: 5 },
  referenceVerticale: { statut: "declaree", code: vertical, libelle: "Datum du témoin" },
});
const coord = [-10, -5, 0, 5, 10];
const alt = (x: number, y: number) => 412 + 0.05 * x - 0.02 * y;
const profils = (versionId: string, hausse = 0, trou = false) =>
  coord.map((y) =>
    coord.map((x) => {
      const [lon, lat] = depuisDessin(geo, x, y);
      return { lon, lat, altitude: trou && x === 0 && y === 0 ? null : alt(x, y) + hausse, source: versionId };
    }),
  );
const info = (t: Extract<ReturnType<typeof construireTerrainSite>, { ok: true }>, versionId: string) => ({
  produit: "MNT" as const,
  largeur: 20,
  profondeur: 20,
  pas: 5,
  zero,
  referenceVerticale: vertical,
  sources: [source(versionId)],
  points: t.points,
  lacunes: t.lacunes,
  triangles: t.faces.length,
  charge: "2026-12-06T00:00:00Z",
});
const p = (x: number, y: number, z: number) => ({ x, y, z });

test("Planche : mise à jour du terrain sans remapper le bâtiment ni le rayon natif", () => {
  const t1 = construireTerrainSite(geo, profils("MNT-1"), zero, 5);
  const t2 = construireTerrainSite(geo, profils("MNT-2", 0.2), zero, 5);
  if (!t1.ok || !t2.ok) throw new Error("Terrain invalide");
  const groupe = creerGroupeDepuisFaces(modeleVide(), [[[p(-2, -2, 8), p(2, -2, 8), p(2, 2, 8), p(-2, 2, 8)]]], {
    nom: "Bâtiment témoin",
    tolerance: 1e-6,
  });
  const bim = classerObjetIfc(groupe.modele, groupe.occurrence, "IfcPlate", "Plaque témoin");
  if (!bim.ok) throw new Error("Classe BIM témoin refusée");
  const a = poserTerrainSite(bim.modele, t1.faces, info(t1, "MNT-1"), "Terrain");
  const b = poserTerrainSite(a.modele, t2.faces, info(t2, "MNT-2"), "Terrain");
  const [lon, lat] = depuisDessin(geo, 0.75, 0.25);
  const g = placerPositionDiagrammeSite({ emplacement: geo, versionPlanche: "P2", zero, vertical }, source("MNT-2"), {
    crs: "OGC:CRS84",
    lon,
    lat,
    altitude: alt(0.75, 0.25) + 0.2,
  });
  assert.equal(g.genre, "pret");
  if (g.genre !== "pret" || g.z === null) throw new Error("Altitude absente");
  assert.ok(Math.abs(altitudeTerrainSite(b.modele, g.x, g.y)!.z - g.z) < 1e-7);
  const rayon = { origine: p(g.x, g.y, 50), direction: p(0, 0, -1) };
  for (const m of [a.modele, b.modele]) {
    assert.equal(viser(m, rayon, 0.01)?.chemin[0], groupe.occurrence);
    assert.deepEqual(m.racine.occurrences[groupe.occurrence], bim.modele.racine.occurrences[groupe.occurrence]);
    assert.deepEqual(classeurIfc(m)(groupe.occurrence), classeurIfc(bim.modele)(groupe.occurrence));
    assert.equal(referencerImpactTerrainSite(m, "P1", [groupe.occurrence]), null);
  }
  const ifc = (m: typeof a.modele) => {
    const document = exporterIfcStructure(m, {
      schema: "IFC4",
      georef: false,
      nom: "Témoin",
      maintenant: new Date("2026-12-06T00:00:00Z"),
      reference: null,
    });
    const plaque = [...lireStep(document.contenu).entites.values()].find((e) => e.type === "IFCPLATE");
    assert.ok(plaque);
    const guid = texteDe(plaque.args[0]);
    assert.match(guid ?? "", /^[0-9A-Za-z_$]{22}$/);
    return guid;
  };
  assert.equal(ifc(a.modele), ifc(b.modele));
  assert.ok(b.remplace);
  assert.notEqual(a.occurrence, b.occurrence);
  assert.equal(terrainSiteDe(b.modele)?.info.sources[0]?.versionId, "MNT-2");
  const rayonTerrain = { origine: p(4.4, 3.7, 50), direction: p(0, 0, -1) };
  const hit = viser(a.modele, rayonTerrain, 0.01);
  const capture = referencerImpactTerrainSite(a.modele, "P1", hit?.chemin ?? []);
  assert.ok(capture);
  assert.equal(impactTerrainSiteCourant(a.modele, "P1", capture), true);
  assert.equal(impactTerrainSiteCourant(a.modele, "P2", capture), false);
  assert.equal(impactTerrainSiteCourant(b.modele, "P1", capture), false);
  assert.equal(impactTerrainSiteCourant(a.modele, "P1", { ...capture, versionsTerrain: ["MNT-2"] }), false);
  assert.equal(
    placerPositionDiagrammeSite({ emplacement: geo, versionPlanche: "P2", zero, vertical: "autre-datum" }, source("MNT-2"), {
      crs: "OGC:CRS84",
      lon,
      lat,
      altitude: alt(0.75, 0.25) + 0.2,
    }).genre,
    "refus",
  );
});

test("Atelier : même semis concordant là où il est complet ; un trou interdit une conversion automatique", () => {
  const points = coord.flatMap((y) => coord.map((x) => p(x, y, alt(x, y) - zero)));
  const q = { x: 3, y: 7 };
  assert.ok(Math.abs(altitudeTerrain({ points }, q)! - (alt(q.x, q.y) - zero)) < 1e-7);
  const trou = construireTerrainSite(geo, profils("MNT-1", 0, true), zero, 5);
  if (!trou.ok) throw new Error("Terrain invalide");
  const planche = poserTerrainSite(modeleVide(), trou.faces, info(trou, "MNT-1"), "Terrain");
  const sansCentre = points.filter(({ x, y }) => x !== 0 || y !== 0);
  assert.equal(altitudeTerrainSite(planche.modele, 0, 0), null);
  assert.notEqual(altitudeTerrain({ points: sansCentre }, { x: 0, y: 0 }), null);
  assert.deepEqual(
    admettreSemisGeoData({ points: sansCentre, triangles: trianglesTerrain({ points: sansCentre }), lacunes: trou.lacunes }),
    { ok: false, cause: "lacune" },
  );
  assert.equal(altitudeTerrain({ points }, { x: 30, y: 30 }), null);
});

test("Atelier : un semis identique est admis, avec une copie des points et sans exiger l'ordre des triangles", () => {
  const points = [p(0, 0, 0), p(5, 0, 2), p(5, 5, 8), p(0, 5, -3)];
  const triangles = trianglesTerrain({ points })
    .reverse()
    .map(([a, b, c]) => [b, a, c] as const);
  const accord = admettreSemisGeoData({ points, triangles, lacunes: 0 });
  assert.ok(accord.ok);
  assert.notEqual(accord.semis, points);
  assert.notEqual(accord.semis[0], points[0]);
  assert.deepEqual(accord.semis, points);
});

test("Atelier : refuse une autre diagonale, un masque non représentable et des entrées invalides", () => {
  const points = [p(0, 0, 0), p(5, 0, 2), p(5, 5, 8), p(0, 5, -3)];
  const natives = trianglesTerrain({ points });
  const opposees = natives.every((t) => t.includes(0) && t.includes(2))
    ? ([
        [0, 1, 3],
        [1, 2, 3],
      ] as const)
    : ([
        [0, 1, 2],
        [0, 2, 3],
      ] as const);
  for (const triangles of [opposees, [natives[0]!]]) {
    assert.deepEqual(admettreSemisGeoData({ points, triangles, lacunes: 0 }), { ok: false, cause: "topologie" });
  }
  assert.deepEqual(admettreSemisGeoData({ points, triangles: [[0, 0, 1]], lacunes: 0 }), { ok: false, cause: "entree" });
  assert.deepEqual(admettreSemisGeoData({ points, triangles: [[0, 1, 50]], lacunes: 0 }), { ok: false, cause: "entree" });
  assert.deepEqual(admettreSemisGeoData({ points: [...points, p(0, 0, 2)], triangles: natives, lacunes: 0 }), {
    ok: false,
    cause: "entree",
  });
  assert.deepEqual(
    admettreSemisGeoData({ points: Array.from({ length: 1001 }, (_, i) => p(i, i, 0)), triangles: natives, lacunes: 0 }),
    { ok: false, cause: "hors-pilote" },
  );
});

test("Planche : au retour des deux réponses, seul l'impact du relief en place peut être retenu", async () => {
  const charger = (modele: ReturnType<typeof modeleVide>, version: string, hausse: number) => {
    const t = construireTerrainSite(geo, profils(version, hausse), zero, 5);
    if (!t.ok) throw new Error("Terrain invalide");
    return poserTerrainSite(modele, t.faces, info(t, version), "Terrain");
  };
  const rayon = { origine: p(4.4, 3.7, 50), direction: p(0, 0, -1) };
  const premier = charger(modeleVide(), "MNT-1", 0);
  let courant = premier.modele;
  const capturer = () => {
    const impact = referencerImpactTerrainSite(courant, "P1", viser(courant, rayon, 0.01)?.chemin ?? []);
    assert.ok(impact);
    return impact;
  };
  const ancien = capturer();
  const reponseTardive = Promise.resolve(ancien).then((impact) => impactTerrainSiteCourant(courant, "P1", impact));
  const suivant = charger(courant, "MNT-2", 0.2);
  courant = suivant.modele;
  const present = capturer();
  assert.equal(present.occurrence, suivant.occurrence);
  assert.equal(impactTerrainSiteCourant(courant, "P1", present), true);
  assert.equal(await reponseTardive, false);
  assert.equal(terrainSiteDe(courant)?.occurrence, suivant.occurrence);
});
