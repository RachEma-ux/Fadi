import { expect, it } from "vitest";
import { modeleVide } from "./geometrie-libre.js";
import { altitudeTerrainSite, poserTerrainSite, terrainSiteDe, trianglesDuTerrain } from "./terrain-site.js";
import { fusionnerLeve, type LeveSite } from "./planche-c3-leve.js";

const p = (x: number, y: number, altitude = 105) => ({ x, y, altitude });
const leve: LeveSite = { repere: "local", source: "Essai", systemeVertical: "Essai",
  contour: [p(2,2),p(8,2),p(8,8),p(2,8)], interieurs: [p(5,5,108)] };
const a = {x:0,y:0,z:0}, b = {x:10,y:0,z:0}, c = {x:10,y:10,z:0}, d = {x:0,y:10,z:0};
const terrain = poserTerrainSite(modeleVide(), [[[a,b,c]],[[a,c,d]]], {
  produit: "MNT", largeur:10, profondeur:10, pas:10, zero:100, referenceVerticale:"Essai", systemeVertical:"Essai",
  sources:[{versionId:"test", referenceVerticale:{statut:"declaree",libelle:"Essai"}}],
  points:4, lacunes:0, triangles:2, charge:"2026-12-19",
}, "Essai").modele;

it("conserve l'extérieur, le contour inclus, un sommet sur la diagonale et les deux provenances", () => {
  const r = fusionnerLeve(terrain, leve, "Fusion");
  if (!r.ok) throw Error(r.erreur);
  expect(r.ecarts.map(e=>e.ecart)).toEqual([5,5,5,5,8]);
  expect(altitudeTerrainSite(r.modele,5,5)?.z).toBeCloseTo(8);
  expect(altitudeTerrainSite(r.modele,2,5)?.z).toBeCloseTo(5);
  expect(altitudeTerrainSite(r.modele,1,5)?.z).toBeCloseTo(0);
  expect(altitudeTerrainSite(r.modele,5,5)?.sourceLeve).toBe("Essai");
  expect(altitudeTerrainSite(r.modele,1,5)?.sourceLeve).toBeUndefined();
  expect(altitudeTerrainSite(terrain,5,5)?.z).toBe(0);
  expect(terrainSiteDe(r.modele)?.info.leve).toEqual(leve);
  expect(terrainSiteDe(r.modele)?.info.sources).toEqual(terrainSiteDe(terrain)?.info.sources);
  const aire = trianglesDuTerrain(r.modele, r.occurrence).reduce((s,[a,b,c]) =>
    s + Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/2,0);
  expect(aire).toBeCloseTo(100);
});
it("respecte un contour concave horaire et distingue un écart nul d'une absence", () => {
  const r = fusionnerLeve(terrain, {...leve, contour:[p(1,1,100),p(1,8),p(4,4),p(11,8),p(9,1)],interieurs:[]}, "Fusion");
  if (!r.ok) throw Error(r.erreur);
  expect(r.ecarts[0]?.ecart).toBe(0);
  expect(r.ecarts[3]?.ecart).toBeNull();
  expect(altitudeTerrainSite(r.modele,4,7)?.z).toBeCloseTo(0);
});
it("refuse les sources, points et contours invalides", () => {
  for (const delta of [{source:" "},{systemeVertical:"autre"},{interieurs:[p(1,1)]},{interieurs:[p(4,4,NaN)]},
    {contour:[p(0,0),p(3,3),p(0,3),p(3,0)]},{contour:[p(0,0),p(1,1),p(0,0)]}])
    expect(fusionnerLeve(terrain,{...leve,...delta},"Fusion").ok).toBe(false);
});

it("ne convertit pas en altitude un champ JSON absent, nul ou textuel", () => {
  for (const altitude of [null, "", "105", false, undefined]) {
    const interieurs = JSON.parse(JSON.stringify([{ x: 5, y: 5, altitude }]));
    expect(fusionnerLeve(terrain, { ...leve, interieurs }, "Fusion")).toMatchObject({ ok: false, erreur: "point" });
  }
  const r = fusionnerLeve(terrain, { ...leve, interieurs: [p(5, 5, 0)] }, "Fusion");
  if (!r.ok) throw Error(r.erreur);
  expect(r.ecarts.at(-1)?.ecart).toBe(-100);
});

it("laisse ouverte une lacune hors levé et garde la provenance après relecture", () => {
  const info = terrainSiteDe(terrain)!.info;
  const trou = poserTerrainSite(modeleVide(), [[[a, b, c]]], { ...info, triangles: 1, lacunes: 1 }, "Essai").modele;
  const r = fusionnerLeve(trou, leve, "Fusion");
  if (!r.ok) throw Error(r.erreur);
  const relu = JSON.parse(JSON.stringify(r.modele));
  expect(r.ecarts[3]).toEqual({ altitudePublique: null, ecart: null });
  expect(altitudeTerrainSite(relu, 1, 9)).toBeNull();
  expect(altitudeTerrainSite(relu, 3, 7)?.sourceLeve).toBe(leve.source);
  expect(altitudeTerrainSite(relu, 9, 1)?.sourceLeve).toBeUndefined();
  expect(fusionnerLeve(relu, leve, "Autre")).toEqual({ ok: false, erreur: "deja-fusionne" });
});

it("refuse la fusion si la soudure supprime des faces du levé",()=>{
  const r=fusionnerLeve(terrain,{...leve,interieurs:[p(2+1e-7,2+1e-7)]},"Fusion");
  expect(r.ok).toBe(false);
  expect(altitudeTerrainSite(terrain,1,1)?.sourceLeve).toBeUndefined();
  expect(altitudeTerrainSite(terrain,9,1)?.sourceLeve).toBeUndefined();
});
