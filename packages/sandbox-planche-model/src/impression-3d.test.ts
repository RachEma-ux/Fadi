import { describe, expect, it } from "vitest";
import { ajouterRectangle, creerGroupeDepuisFaces, grouper, modeleVide, pousserTirer, contexte } from "./geometrie-libre.js";
import { exporterStl, exporterStlImpression } from "./echanges.js";
import { maillagesPourImpression } from "./representation.js";
import { BUDGET_IMPRESSION, budgetEpaisseurs, encombrementImpression, epaisseursImpression } from "./impression-3d.js";
import { v3 } from "./vecteur.js";

function temoin() {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 2, 0)).modele;
  const b = pousserTirer(r, Object.keys(r.racine.faces)[0]!, 0.2).modele;
  const g = grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)], { nom: "Plaque", genre: "composant" }).modele;
  const id = Object.keys(g.racine.occurrences)[0]!;
  return { id, m: ajouterRectangle(g, v3(5, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele };
}

function cube(cote: number) {
  const base = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(cote, 0, 0), v3(0, cote, 0)).modele;
  const extrusion = pousserTirer(base, Object.keys(base.racine.faces)[0]!, cote).modele;
  return grouper(extrusion, [...Object.keys(extrusion.racine.faces), ...Object.keys(extrusion.racine.aretes)], { nom: "Cube" }).modele;
}

describe("Contrôle Impression 3D", () => {
  it("conserve le périmètre et convertit vers le plateau en mm", () => {
    const { m, id } = temoin();
    const x = maillagesPourImpression(m, [{ genre: "objet", chemin: [id] }]);
    expect(x).toHaveLength(1);
    expect(x[0]?.facesParTriangle).toHaveLength(12);
    expect(new Set(x[0]?.facesParTriangle)).toEqual(new Set(Object.keys(contexte(m, id).faces)));
    expect(encombrementImpression(x, [180, 120, 20], 20)).toMatchObject({ ok: true, dimensionsMm: [200, 100, 10], depasse: [true, false, false], borneParAxe: [2, 1, 1] });
    expect(encombrementImpression(x, [200, 100, 10], 20)).toMatchObject({ depasse: [false, false, false] });
    expect(encombrementImpression([], [200, 100, 10], 20)).toEqual({ ok: false, raison: "vide" });
    expect(maillagesPourImpression(m, "tout")).toHaveLength(2);
  });
  it("limite les parois fines aux rayons conclusifs et borne le travail", () => {
    const { m, id } = temoin();
    const x = maillagesPourImpression(m, [{ genre: "objet", chemin: [id] }]);
    const r = epaisseursImpression(x, 20, 10.1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const fines = r.objets[0]!.faces.filter((f) => f.fine);
      expect(fines).toHaveLength(2);
      for (const f of fines) expect(f.mm).toBeCloseTo(10, 10);
      expect(r.objets[0]!.faces.map((f) => f.sansMesure)).toEqual([0, 0, 0, 0, 0, 0]);
    }
    const grand = { ...x[0]!, triangles: Array(BUDGET_IMPRESSION.rayons * 3 + 3).fill(0) };
    expect(epaisseursImpression([grand], 20, 10.1)).toMatchObject({ ok: false, raison: "budget" });
    const ouvert = epaisseursImpression(maillagesPourImpression(m, "tout"), 20, 10.1);
    expect(ouvert.ok && ouvert.objets[0]?.faces.every((f) => f.mm === null)).toBe(true);
  });
  it("conserve l'ancien STL et refuse l'ouvert sauf consentement explicite", () => {
    const { m, id } = temoin();
    const avant = JSON.stringify(m), ancien = exporterStl(m).contenu;
    const tout = maillagesPourImpression(m, "tout");
    expect(exporterStlImpression(m, tout, 20)).toMatchObject({ ok: false, raison: "ouvert", objets: [{ id: "racine" }] });
    const r = exporterStlImpression(m, maillagesPourImpression(m, [{ genre: "objet", chemin: [id] }]), 20);
    expect(r).toMatchObject({ ok: true, export: { triangles: 12, objets: 1 } });
    if (r.ok) {
      expect(r.export.contenu).toContain("solid Planche_mm");
      expect(r.export.contenu).toMatch(/vertex 200 100 10/);
      expect(r.export.contenu).not.toContain("vertex 300");
    }
    expect(exporterStlImpression(m, tout, 20, true)).toMatchObject({ ok: true, export: { triangles: 14 } });
    // Une surface ouverte ne se transforme pas en "volume nul" si une mesure technique vaut zéro.
    const surface = { ...tout.find(x => x.id === "racine")!, volume: 0 };
    expect(encombrementImpression([surface], [200, 100, 10], 20)).toMatchObject({ ouverts: [surface], volumesNuls: [] });
    expect(exporterStlImpression(m, [surface], 20, true)).toMatchObject({ ok: true, export: { triangles: 2 } });
    expect(exporterStl(m).contenu).toBe(ancien);
    expect(JSON.stringify(m)).toBe(avant);
  });
  it("signale l'enveloppe fermée de volume nul et refuse le STL même forcé", () => {
    const contour = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 2, 0), v3(0, 2, 0)];
    const { modele, occurrence } = creerGroupeDepuisFaces(modeleVide(), [[contour], [[...contour].reverse()]], { nom: "Faces coïncidentes" });
    const mesh = maillagesPourImpression(modele, [{ genre: "objet", chemin: [occurrence] }]);
    expect(mesh).toHaveLength(1);
    expect(mesh[0]).toMatchObject({ solide: false, volume: 0, volumeNul: true });
    expect(mesh[0]?.triangles).toHaveLength(12);
    expect(encombrementImpression(mesh, [200, 100, 10], 20)).toMatchObject({ ok: true, volumesNuls: mesh, ouverts: [] });
    expect(budgetEpaisseurs(mesh)).toMatchObject({ rayons: 0, tests: 0 });
    for (const forcer of [false, true]) {
      expect(exporterStlImpression(modele, mesh, 20, forcer)).toEqual({ ok: false, raison: "volume-nul", objets: mesh });
    }
    expect(exporterStl(modele)).toMatchObject({ triangles: 4, nonEtanches: 0 });
  });
  it("refuse les facettes écrasées par l'échelle et conserve les petits volumes positifs", () => {
    const modele = cube(0.0001);
    const mesh = maillagesPourImpression(modele, "tout");
    expect(mesh[0]?.triangles).toHaveLength(36);
    const metre = exporterStl(modele);
    expect(metre.contenu).toContain("vertex 0.0001");
    const echelle = 1_000_000;
    expect(encombrementImpression(mesh, [200, 100, 10], echelle)).toMatchObject({
      ok: true, dimensionsMm: [1.0000000000000001e-7, 1.0000000000000001e-7, 1.0000000000000001e-7], ouverts: [], volumesNuls: [],
    });
    expect(exporterStlImpression(modele, mesh, 200_000)).toMatchObject({ ok: true, export: { triangles: 12 } });
    for (const forcer of [false, true]) {
      expect(exporterStlImpression(modele, mesh, echelle, forcer)).toEqual({ ok: false, raison: "degenerescence" });
    }
    expect(exporterStl(modele)).toEqual(metre);

    const plusPetit = cube(0.00005);
    const petitMesh = maillagesPourImpression(plusPetit, "tout");
    expect(petitMesh[0]?.solide).toBe(true);
    expect(petitMesh[0]?.volume).toBeGreaterThan(0);
    expect(petitMesh[0]?.volume).toBeLessThan(1e-12);
    expect(exporterStlImpression(plusPetit, petitMesh, 1)).toMatchObject({ ok: true, export: { triangles: 12 } });
  });
  it("refuse un triangle sérialisé aligné même si ses trois sommets restent distincts", () => {
    const { modele } = creerGroupeDepuisFaces(
      modeleVide(),
      [[[v3(0, 0, 0), v3(1, 3, 0), v3(2, 6.0000002, 0)]]],
      { nom: "Triangle presque aligné" },
    );
    const mesh = maillagesPourImpression(modele, "tout");
    expect(mesh[0]?.positions).toContain(6.0000002);
    expect(exporterStlImpression(modele, mesh, 1_000, true)).toEqual({ ok: false, raison: "degenerescence" });
  });
  it("différencie les chemins physiques de deux instances imbriquées et ignore les objets masqués", () => {
    const { m, id } = temoin();
    const g = grouper(m, [id], { nom: "Parent", genre: "composant" }).modele;
    const p = Object.keys(g.racine.occurrences)[0]!;
    const parent = g.racine.occurrences[p]!;
    const ailleurs = [...parent.transformation];
    ailleurs[3] = (ailleurs[3] ?? 0) + 10;
    const clone = { ...g, racine: { ...g.racine, occurrences: {
      ...g.racine.occurrences,
      autre: { ...parent, id: "autre", transformation: ailleurs },
      cache: { ...parent, id: "cache", masquee: true },
    } } };
    const enfant = Object.keys(contexte(g, p).occurrences)[0]!;
    const deux = maillagesPourImpression(clone, [{ genre: "objet", chemin: [p] }, { genre: "objet", chemin: ["autre", enfant] }, { genre: "objet", chemin: ["cache", enfant] }, { genre: "objet", chemin: [p, enfant] }]);
    expect(deux.map((x) => x.chemin)).toEqual([["autre", enfant], [p, enfant]]);
    expect(deux[0]!.positions[0]! - deux[1]!.positions[0]!).toBeCloseTo(10);
    expect(deux.every((x) => x.solide)).toBe(true);
    expect(exporterStlImpression(clone, deux, 20).ok).toBe(true);
    const face = deux[0]!.facesParTriangle[0]!;
    const une = maillagesPourImpression(clone, [{ genre: "face", chemin: ["autre", enfant], id: face }]);
    expect(une).toHaveLength(1);
    expect(new Set(une[0]!.facesParTriangle)).toEqual(new Set([face]));
    expect(une[0]!.solide).toBe(false);
  });
});
