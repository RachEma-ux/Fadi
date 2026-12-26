import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES } from "./commandes/index.js";
import { modeleVide } from "./modele.js";
import { altitudeTerrain, trianglesTerrain } from "./batiment-p2.js";
import { admettreSemisGeoData, PLAFOND_SEMIS_GEODATA_ATELIER } from "./terrain-site-topologie.js";

type Temoin = Parameters<typeof admettreSemisGeoData>[0];
type Cause = Extract<ReturnType<typeof admettreSemisGeoData>, { ok: false }>["cause"];
const point = (x: number, y: number, z: number) => ({ x, y, z });

function creerTerrain(points: Temoin["points"]) {
  return appliquerLot(modeleVide(), {
    requestId: "liv-021-semis", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Semis témoin",
    commands: [
      { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } },
      { type: "terrain.creer", params: { id: "t", niveauId: "n1", points } },
    ],
  }).etat.objets["t"];
}

function carre() {
  const points = [point(0, 0, 0), point(5, 0, 2), point(5, 5, 8), point(0, 5, -3)];
  const triangles = trianglesTerrain({ points });
  expect(triangles).toHaveLength(2);
  return { points, triangles, lacunes: 0 };
}

function verifierRefus(temoin: Temoin, cause: Cause) {
  const avant = structuredClone(temoin);
  expect(admettreSemisGeoData(temoin)).toEqual({ ok: false, cause });
  expect(temoin).toStrictEqual(avant);
}

describe("Admission d’un semis GeoData dans le terrain Atelier", () => {
  it("ignore l’ordre et l’orientation des facettes et copie les points dans leur ordre d’origine", () => {
    const { points, triangles } = carre();
    const temoin = { points, triangles: triangles.reverse().map(([a, b, c]) => [b, a, c] as const), lacunes: 0 };
    const avant = structuredClone(temoin);
    const r = admettreSemisGeoData(temoin);
    expect(temoin).toStrictEqual(avant);
    expect.assert(r.ok);
    expect(r.semis).toStrictEqual(points);
    expect(r.semis).not.toBe(points);
    r.semis.forEach((p, i) => expect(p).not.toBe(points[i]));
  });

  it("refuse la diagonale opposée à nombre de faces égal et une face contradictoire en plus", () => {
    const t = carre();
    const diagonale02 = t.triangles.every(f => f.includes(0) && f.includes(2));
    const autres = diagonale02 ? [[0, 1, 3], [1, 2, 3]] as const : [[0, 1, 2], [0, 2, 3]] as const;
    // Au centre, l'autre diagonale donnerait une autre altitude sur ce carré non plan.
    const [a, b] = diagonale02 ? [1, 3] as const : [0, 2] as const;
    const z = altitudeTerrain(t, { x: 2.5, y: 2.5 });
    expect(z).not.toBeNull();
    expect(z).not.toBe((t.points[a]!.z + t.points[b]!.z) / 2);
    verifierRefus({ ...t, triangles: autres }, "topologie");
    verifierRefus({ ...t, triangles: [...t.triangles, autres[0]] }, "topologie");
  });

  it("refuse la lacune déclarée et le trou intérieur non déclaré que Delaunay comblerait", () => {
    const coord = [-10, -5, 0, 5, 10];
    const points = coord.flatMap(y => coord.map(x => point(x, y, 2 + 0.05 * x - 0.02 * y)))
      .filter(p => p.x !== 0 || p.y !== 0);
    const triangles = trianglesTerrain({ points });
    expect(altitudeTerrain({ points }, { x: 0, y: 0 })).toBeCloseTo(2);
    expect(altitudeTerrain({ points }, { x: 30, y: 30 })).toBeNull();
    verifierRefus({ points, triangles, lacunes: 1 }, "lacune");
    const sansCentre = triangles.filter(f => f.some(i => Math.hypot(points[i]!.x, points[i]!.y) > 5));
    expect(sansCentre.length).toBeGreaterThan(0);
    expect(sansCentre.length).toBeLessThan(triangles.length);
    verifierRefus({ points, triangles: sansCentre, lacunes: 0 }, "topologie");
  });

  it("refuse une facette répétée même en sens inverse", () => {
    const t = carre();
    const [a, b, c] = t.triangles[0]!;
    verifierRefus({ ...t, triangles: [t.triangles[0]!, [b, a, c]] }, "entree");
  });

  it.each([0, -1, 1.5, 4, NaN])("refuse l’indice répété, non entier ou hors du semis (%s)", i => {
    verifierRefus({ ...carre(), triangles: [[0, 1, i]] }, "entree");
  });

  it.each([-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1])("refuse le décompte de lacunes invalide (%s)", lacunes => {
    verifierRefus({ ...carre(), lacunes }, "entree");
  });

  it.each([
    point(0.0000004, 0, 1), point(0, -0.0000004, 1), point(-0.0000005, 0, 1),
  ])("refuse comme terrain.creer les positions confondues au micromètre (%j)", voisin => {
    const points = [point(0, 0, 0), voisin, point(0, 1, 2)];
    expect(() => creerTerrain(points)).toThrow(/deux points du semis ont la même position en plan/);
    verifierRefus({ points, triangles: [[0, 1, 2]], lacunes: 0 }, "entree");
  });

  it("transmet le semis admis à terrain.creer sans arrondir les coordonnées du relief", () => {
    const points = [point(0, 0, 0), point(0.0000005, 0, 1), point(0, 1, 2)];
    const admission = admettreSemisGeoData({ points, triangles: [[0, 1, 2]], lacunes: 0 });
    expect.assert(admission.ok);
    expect(creerTerrain(admission.semis)).toMatchObject({ classe: "terrain", params: { points } });
  });

  it("refuse les semis incomplets ou ambigus en plan", () => {
    const t = carre();
    verifierRefus({ ...t, points: t.points.slice(0, 2) }, "entree");
    verifierRefus({ ...t, triangles: [] }, "entree");
    verifierRefus({ ...t, points: [...t.points, point(0, 0, 2)] }, "entree");
  });

  it("accepte les bornes incluses des coordonnées et rejette les dépassements et valeurs non finies", () => {
    const points = [point(-1e7, 0, 0), point(0, 1e7, 1e7), point(1e7, 0, -1e7)];
    const t = { points, triangles: trianglesTerrain({ points }), lacunes: 0 };
    expect(admettreSemisGeoData(t)).toEqual({ ok: true, semis: points });
    for (const p of [point(NaN, 0, 0), point(0, Infinity, 0), point(0, 0, -1e7 - 1), point(1e7 + 1, 0, 0)]) {
      verifierRefus({ ...t, points: [...points, p] }, "entree");
    }
  });

  it("applique les deux limites du pilote avant la conversion", () => {
    expect(PLAFOND_SEMIS_GEODATA_ATELIER).toBe(1_000);
    const points = Array.from({ length: 1_000 }, (_, i) => point(i % 40, Math.floor(i / 40), 0));
    const triangles = trianglesTerrain({ points });
    expect(admettreSemisGeoData({ points, triangles, lacunes: 0 }).ok).toBe(true);
    verifierRefus({ points: [...points, point(0, 25, 0)], triangles, lacunes: 0 }, "hors-pilote");
    const t = carre();
    const limite = Array.from({ length: 2 * t.points.length }, () => t.triangles[0]!);
    verifierRefus({ ...t, triangles: limite }, "entree");
    verifierRefus({ ...t, triangles: [...limite, t.triangles[1]!] }, "hors-pilote");
  });
});
