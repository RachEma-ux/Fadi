import { lireModelePlanche } from "./delta.js";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, grouper, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { exporterIfc, guidIfc, chaineIfc } from "./echanges-ifc.js";
import { exporterObj, exporterStl } from "./echanges.js";
import { ARETES_JONCTIONS_MAX, ErreurImport, construireImport, importerMaillages, jonctionsEnT, poserImport, lireIfc, lireMaillages, lireObj, lireStl } from "./echanges-import.js";
import { rapportImportMaillages, texteRapport } from "./echanges-l6.js";
import { maillagesPlanche } from "./representation.js";
import { v3 } from "./vecteur.js";

const boite = () => {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const b = pousserTirer(r, Object.keys(r.racine.faces)[0]!, 1).modele;
  return grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)], { nom: "Boîte d'essai", genre: "composant" }).modele;
};
const DATE = new Date("2026-10-21T12:00:00Z");

describe("menu de la Planche — export IFC", () => {
  it("IFC4 : un proxy par maillage, 12 triangles, mètre, texte reproductible", () => {
    const r = exporterIfc(boite(), "Essai", DATE);
    expect(r.objets).toBe(1);
    expect(r.triangles).toBe(12);
    expect(r.contenu.startsWith("ISO-10303-21;\n")).toBe(true);
    expect(r.contenu).toContain("FILE_SCHEMA(('IFC4'));");
    expect(r.contenu).toContain("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
    expect(r.contenu).toContain("IFCBUILDINGELEMENTPROXY(");
    expect(r.contenu).toContain("IFCTRIANGULATEDFACESET(");
    expect(r.contenu.trimEnd().endsWith("END-ISO-10303-21;")).toBe(true);
    expect(exporterIfc(boite(), "Essai", DATE).contenu).toBe(r.contenu);
  });
  it("noms STEP : apostrophe doublée, accents échappés ; GlobalId de 22 caractères stable", () => {
    expect(chaineIfc("Boîte d'essai")).toBe("'Bo\\X2\\00EE\\X0\\te d''essai'");
    const g = guidIfc("objet|o1");
    expect(g).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
    expect(guidIfc("objet|o1")).toBe(g);
    expect(guidIfc("objet|o2")).not.toBe(g);
  });
  it("aller-retour IFC : ce que Fadi écrit, Fadi le relit (12 triangles, mètres)", () => {
    const lu = lireIfc(exporterIfc(boite(), "Essai", DATE).contenu);
    expect(lu.echelleFichier).toBe(1);
    expect(lu.maillages).toHaveLength(1);
    expect(lu.maillages[0]!.triangles.length / 3).toBe(12);
  });
  it("unité IFC : millimètre lu ; pied (autre unité) refusé", () => {
    const base = exporterIfc(boite(), "Essai", DATE).contenu;
    expect(lireIfc(base.replace("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")).echelleFichier).toBe(0.001);
    expect(() => lireIfc(base.replace("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", "IFCSIUNIT(*,.LENGTHUNIT.,.MEGA.,.METRE.)"))).toThrow(ErreurImport);
  });
});

describe("menu de la Planche — lecture OBJ / STL", () => {
  it("OBJ : aller-retour d'un export Fadi, indices négatifs et polygones triangulés en éventail", () => {
    const m = boite();
    const lu = lireObj(exporterObj(m, "Essai").contenu);
    expect(lu).toHaveLength(1);
    expect(lu[0]!.triangles.length / 3).toBe(12);
    const carre = lireObj("v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf -4 -3 -2 -1\n");
    expect(carre[0]!.triangles.length / 3).toBe(2);
    expect(() => lireObj("v 0 0 0\nf 1 2 3\n")).toThrow(ErreurImport);
  });
  it("STL ASCII et binaire : mêmes triangles", () => {
    const m = boite();
    const ascii = lireStl(exporterStl(m, "Essai").contenu);
    expect(ascii[0]!.triangles.length / 3).toBe(12);
    const n = 2;
    const buf = new ArrayBuffer(84 + n * 50);
    const v = new DataView(buf);
    v.setUint32(80, n, true);
    const tri = [[0, 0, 0, 1, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0, 0, 1, 0]];
    tri.forEach((t, k) => t.forEach((x, i) => v.setFloat32(84 + k * 50 + 12 + i * 4, x, true)));
    expect(lireStl(new Uint8Array(buf))[0]!.triangles.length / 3).toBe(2);
  });
  it("fichier vide : refus explicite", () => {
    expect(() => lireMaillages("obj", "# rien\n")).toThrow(/Aucun triangle/);
    expect(() => lireMaillages("ifc", "ISO-10303-21;\nDATA;\nENDSEC;\n")).toThrow(/IfcTriangulatedFaceSet/);
  });
});

describe("menu de la Planche — insertion", () => {
  it("un STL de boîte devient un groupe de 6 faces (surface fermée), à l'échelle choisie", () => {
    const lu = lireMaillages("stl", exporterStl(boite(), "Essai").contenu);
    const r = importerMaillages(modeleVide(), lu.maillages, 0.001);
    expect(r.objets).toBe(1);
    expect(r.triangles).toBe(12);
    const defs = Object.values(r.modele.definitions);
    expect(defs).toHaveLength(1);
    const mesh = maillagesPlanche(r.modele)[0]!;
    const xs = [...Array(mesh.positions.length / 3).keys()].map((i) => mesh.positions[i * 3]!);
    expect(Math.max(...xs)).toBeCloseTo(0.002, 6);
  });
  it("triangle d'aire nulle ignoré et compté", () => {
    const r = importerMaillages(modeleVide(), [{ nom: "T", positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0], triangles: [0, 1, 2, 0, 1, 3] }], 1);
    expect(r.triangles).toBe(1);
    expect(r.ignores).toBe(1);
  });
  it("cas 4, étape 7a : construction quasi linéaire, hors du modèle, progression par paquets, puis pose", () => {
    // Terrain gaufré de n × n cases, deux triangles par case, aucune paire coplanaire : rien ne fusionne.
    const gaufre = (n: number) => {
      const positions: number[] = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.push(i, j, ((i * 7 + j * 13) % 5) * 0.1 + i * j * 1e-3);
      const triangles: number[] = [];
      const k = (i: number, j: number) => j * (n + 1) + i;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) triangles.push(k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j), k(i + 1, j + 1), k(i, j + 1));
      return { nom: "Terrain", positions, triangles };
    };
    const duree = (n: number) => {
      const t0 = performance.now();
      construireImport([gaufre(n)], 1);
      return performance.now() - t0;
    };
    duree(20);
    const petit = duree(50); // 5 000 triangles
    const grand = duree(100); // 20 000 triangles
    expect(grand / Math.max(petit, 1)).toBeLessThan(10); // quadratique : × 16
    const avance: number[] = [];
    const c = construireImport([gaufre(60)], 1, "x", (f) => avance.push(f));
    expect(avance.at(-1)).toBe(7200);
    expect(avance.length).toBeGreaterThan(2);
    const r = poserImport(modeleVide(), c.contenus, c.ignores, 1);
    expect([r.objets, r.triangles]).toEqual([1, 7200]);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
    // Un plan carré découpé en 2 × 2 cases (8 triangles) fusionne en une face de 4 côtés (sommets alignés retirés).
    const plan = { nom: "P", positions: [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0, 0, 2, 0, 1, 2, 0, 2, 2, 0], triangles: [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 3, 4, 7, 3, 7, 6, 4, 5, 8, 4, 8, 7] };
    const p = importerMaillages(modeleVide(), [plan], 1);
    const def = Object.values(p.modele.definitions)[0]!;
    expect(Object.values(def.contenu.faces).map((f) => f.exterieur.length)).toEqual([4]);
    expect(Object.keys(def.contenu.aretes)).toHaveLength(4);
    // Un carré percé (anneau de 8 triangles) garde son trou.
    const anneau = { nom: "A", positions: [0, 0, 0, 3, 0, 0, 3, 3, 0, 0, 3, 0, 1, 1, 0, 2, 1, 0, 2, 2, 0, 1, 2, 0], triangles: [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
    const a = Object.values(importerMaillages(modeleVide(), [anneau], 1).modele.definitions)[0]!;
    const fa = Object.values(a.contenu.faces);
    expect(fa.map((f) => [f.exterieur.length, f.trous.map((t) => t.length)])).toEqual([[4, [4]]]);
  });
});

describe("menu de la Planche — fusion des triangles coplanaires", () => {
  it("un cube de 12 triangles devient 6 faces et 12 arêtes, sans face fantôme", () => {
    const sommets = [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [2, 2, 2], [0, 2, 2]];
    const tris = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
    const m = { nom: "Cube", positions: sommets.flat(), triangles: tris.flat() };
    const r = importerMaillages(modeleVide(), [m], 1);
    expect(r.triangles).toBe(12);
    const def = Object.values(r.modele.definitions)[0]!;
    expect(Object.keys(def.contenu.faces)).toHaveLength(6);
    expect(Object.keys(def.contenu.aretes)).toHaveLength(12);
    const mesh = maillagesPlanche(r.modele)[0]!;
    expect(mesh.triangles.length / 3).toBe(12);
  });
});

describe("jonctions en T à l'import (étalon E-FAB-10)", () => {
  const maillage = (positions: number[], triangles: number[]) => [{ nom: "m", positions, triangles }];
  // Grand triangle posé contre deux petits : leur sommet commun touche le milieu de sa base.
  const T = maillage([0, 0, 0, 2, 0, 0, 1, 2, 0, 1, 0, 0, 1, -1, 0], [0, 1, 2, 0, 4, 3, 3, 4, 1]);

  it("le sommet posé au milieu d'une arête voisine est compté, à toute échelle et loin de l'origine", () => {
    expect(jonctionsEnT(T, 1)).toBe(1);
    expect(jonctionsEnT(T, 0.001)).toBe(1);
    expect(jonctionsEnT([{ ...T[0]!, positions: T[0]!.positions.map((v, i) => v + (i % 3 === 1 ? 6_600_000 : 700_000)) }], 1)).toBe(1);
  });

  it("rien à signaler si l'arête connaît le sommet, sur un bord simple, ou entre deux objets distincts", () => {
    expect(jonctionsEnT(maillage(T[0]!.positions as number[], [0, 3, 2, 3, 1, 2, 0, 4, 3, 3, 4, 1]), 1)).toBe(0);
    expect(jonctionsEnT(maillage([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), 1)).toBe(0);
    expect(jonctionsEnT([...maillage(T[0]!.positions as number[], [0, 1, 2]), ...maillage(T[0]!.positions as number[], [0, 4, 3, 3, 4, 1])], 1)).toBe(0);
  });

  it("trop d'arêtes libres : non évalué, jamais zéro", () => {
    const n = Math.ceil(ARETES_JONCTIONS_MAX / 3) + 1;
    const positions = Array.from({ length: n }, (_, i) => [i * 2, 0, 0, i * 2 + 1, 0, 0, i * 2, 1, 0]).flat();
    expect(jonctionsEnT(maillage(positions, positions.map((_, i) => i).slice(0, 3 * n)), 1)).toBeNull();
  });

  it("le rapport archivé le dit ; il se tait quand il n'y en a pas", () => {
    const texte = (jonctions: number | null) => texteRapport(rapportImportMaillages("obj", "m.obj", { objets: 1, triangles: 3, ignores: 0, jonctions }, "d"));
    expect(texte(2)).toContain("Jonctions en T dans le fichier : 2");
    expect(texte(null)).toContain("Jonctions en T : non évaluées");
    expect(texte(0)).not.toContain("Jonctions");
  });

  it("60 000 triangles séparés sont jugés en quelques secondes", () => {
    const positions: number[] = [];
    for (let i = 0; i < 60_000; i++) { const [x, y] = [i % 250, Math.floor(i / 250)]; positions.push(x, y, 0, x + 0.9, y, 0, x, y + 0.9, 0); }
    const t0 = performance.now();
    expect(jonctionsEnT(maillage(positions, positions.map((_, i) => i).slice(0, 180_000)), 1)).toBe(0);
    expect(performance.now() - t0).toBeLessThan(15_000);
  }, 30_000);
});
