import { describe, expect, it } from "vitest";
import { allegerScene, partIncompressible, ANGLE_VIF_ALLEGEMENT } from "./alleger-import.js";
import { construireScene, poserScene, type LectureScene } from "./formats-3d.js";
import { modeleVide } from "./geometrie-libre.js";

/** Sphère UV de rayon r (m) : `n` méridiens, `n / 2` parallèles. */
function sphere(r: number, n: number): { positions: number[]; triangles: number[] } {
  const positions: number[] = [];
  const triangles: number[] = [];
  const p = n / 2;
  for (let j = 0; j <= p; j++)
    for (let i = 0; i < n; i++) {
      const th = (Math.PI * j) / p;
      const ph = (2 * Math.PI * i) / n;
      positions.push(r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th));
    }
  const k = (i: number, j: number) => j * n + (i % n);
  for (let j = 0; j < p; j++)
    for (let i = 0; i < n; i++) {
      if (j > 0) triangles.push(k(i, j), k(i + 1, j), k(i + 1, j + 1));
      if (j < p - 1) triangles.push(k(i, j), k(i + 1, j + 1), k(i, j + 1));
    }
  // pôles : sommets dupliqués par méridien, fondus par la construction
  return { positions, triangles };
}

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const lecture = (poses: number[][]): LectureScene => {
  const s = sphere(0.4, 48);
  return { format: "ply", objets: poses.map((pose) => ({ nom: "Fauteuil", positions: s.positions, triangles: s.triangles, pose, cle: "s" })), matieres: {}, uniteFichier: 1, axeFichier: "z", omis: [] };
};
const decale = (x: number) => [1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe("F15 lot 2 — alléger à l'import", () => {
  it("garde 25 % des faces sous un écart large : triangles divisés, écart mesuré sous le plafond", () => {
    const s = construireScene(lecture([IDENT]), 1, "z");
    const { scene, bilan } = allegerScene(s, { part: 0.25, ecartMax: 0.05, angleVif: ANGLE_VIF_ALLEGEMENT });
    expect(bilan.trianglesAvant).toBe(s.objets[0]!.contenu.triangles);
    expect(bilan.trianglesApres).toBeLessThanOrEqual(Math.ceil(bilan.trianglesAvant * 0.25) + 2);
    expect(bilan.trianglesApres).toBeGreaterThan(0);
    expect(bilan.ecart).toBeGreaterThan(0);
    expect(bilan.ecart).toBeLessThanOrEqual(0.05);
    expect([bilan.alleges, bilan.limites, bilan.gardes]).toEqual([1, 0, 0]);
    expect(s.objets[0]!.contenu.triangles).toBe(bilan.trianglesAvant); // la scène reçue n'est pas touchée
    const p = poserScene(modeleVide(), scene, 1);
    expect(p.occurrences).toHaveLength(1);
  });

  it("écart trop serré pour la part visée : la réduction s'arrête avant (moins réduite), sans dépasser l'écart", () => {
    const s = construireScene(lecture([IDENT]), 1, "z");
    const large = allegerScene(s, { part: 0.1, ecartMax: 0.05, angleVif: 30 }).bilan;
    const serre = allegerScene(s, { part: 0.1, ecartMax: large.ecart / 3, angleVif: 30 }).bilan;
    expect(serre.limites + serre.gardes).toBe(1);
    if (serre.limites) {
      expect(serre.trianglesApres).toBeGreaterThan(large.trianglesApres);
      expect(serre.ecart).toBeLessThanOrEqual(large.ecart / 3 + 1e-12);
    } else expect(serre.trianglesApres).toBe(serre.trianglesAvant);
  });

  it("écart nul : objet posé tel quel ; part 100 % : rien n'est fait", () => {
    const s = construireScene(lecture([IDENT]), 1, "z");
    const nul = allegerScene(s, { part: 0.25, ecartMax: 0, angleVif: 30 });
    expect(nul.bilan.gardes).toBe(1);
    expect(nul.scene.objets[0]).toBe(s.objets[0]);
    expect(allegerScene(s, { part: 1, ecartMax: 0.05, angleVif: 30 }).bilan.trianglesApres).toBe(nul.bilan.trianglesAvant);
  });

  it("composant posé deux fois : réduit une fois, triangles comptés par pose", () => {
    const s = construireScene(lecture([IDENT, decale(2)]), 1, "z");
    expect(s.composants).toBe(1);
    const { scene, bilan } = allegerScene(s, { part: 0.25, ecartMax: 0.05, angleVif: 30 });
    expect(scene.objets).toHaveLength(1);
    expect(scene.objets[0]!.poses).toHaveLength(2);
    expect(bilan.trianglesAvant).toBe(2 * s.objets[0]!.contenu.triangles);
    expect(bilan.trianglesApres).toBe(2 * scene.objets[0]!.contenu.triangles);
  });

  it("part gardée quoi qu'on règle : presque nulle pour une sphère lisse, jamais au-dessus de ce que donne l'allègement", () => {
    expect(partIncompressible(construireScene(lecture([IDENT]), 1, "z"), ANGLE_VIF_ALLEGEMENT)).toBeLessThan(0.001);
    // Flanc ouvert et vrillé : ses bords ne bougent pas.
    const n = 24, positions: number[] = [], triangles: number[] = [];
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= n; i++) positions.push(i / n, j / 8, 0.1 * Math.sin((3 * i) / n) * Math.cos(j / 3));
    for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      triangles.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
    }
    const s = construireScene({ ...lecture([IDENT]), objets: [{ nom: "Voile", positions, triangles, pose: IDENT, cle: "v" }] }, 1, "z");
    const part = partIncompressible(s, ANGLE_VIF_ALLEGEMENT), { bilan } = allegerScene(s, { part: 0.01, ecartMax: 1, angleVif: ANGLE_VIF_ALLEGEMENT });
    expect(part).toBeGreaterThan(0.2);
    expect(bilan.trianglesApres / bilan.trianglesAvant).toBeGreaterThanOrEqual(part - 0.02);
  });

  it("petites pièces ouvertes et sphère dans un même objet : la part gardée reste une borne basse", () => {
    const { positions, triangles } = sphere(1, 48);
    // 400 feuilles séparées de deux triangles : quatre sommets gardés chacune, et deux triangles seulement.
    for (let f = 0; f < 400; f++) {
      const o = positions.length / 3, x = 2 + (f % 20) / 10, y = Math.floor(f / 20) / 10;
      for (const [dx, dy] of [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]] as const) positions.push(x + dx, y + dy, dx);
      triangles.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const s = construireScene({ ...lecture([IDENT]), objets: [{ nom: "Plante", positions, triangles, pose: IDENT, cle: "p" }] }, 1, "z");
    const part = partIncompressible(s, ANGLE_VIF_ALLEGEMENT), { bilan } = allegerScene(s, { part: 0.01, ecartMax: 1, angleVif: ANGLE_VIF_ALLEGEMENT });
    expect(part).toBeCloseTo(801 / bilan.trianglesAvant, 6);
    expect(part).toBeLessThanOrEqual(bilan.trianglesApres / bilan.trianglesAvant);
    expect(bilan.trianglesApres).toBeLessThan(bilan.trianglesAvant / 2);
  });
});
