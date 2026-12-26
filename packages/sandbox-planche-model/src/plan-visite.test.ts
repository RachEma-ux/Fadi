import { describe, expect, it } from "vitest";
import type { LiaisonVisite, LocalVisite } from "./graphe-visite.js";
import { triangulerFace } from "./maillage.js";
import { angleDuPlan, cadrerPlan, donneesPlanVisite, orientationDominante, planDuNiveau, type PointMiniPlan } from "./plan-visite.js";
import { v3, type Vec3 } from "./vecteur.js";

const rectangle = (x: number, y: number, z: number, l: number, h: number): Vec3[] => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + h, z), v3(x, y + h, z)];
const triangles = (bord: Vec3[], trous: Vec3[][]): LocalVisite["triangles"] => {
  const sommets = [...bord, ...trous.flat()], ordre = triangulerFace(bord, trous);
  return Array.from({ length: ordre.length / 3 }, (_, i) => [sommets[ordre[3 * i]!]!, sommets[ordre[3 * i + 1]!]!, sommets[ordre[3 * i + 2]!]!] as const);
};
const local = (id: string, niveau: string, bord: Vec3[], trous: Vec3[][] = []): LocalVisite => ({
  id, niveau, face: `f-${id}`, hauteur: 3, triangles: triangles(bord, trous),
  centre: v3((bord[0]!.x + bord[2]!.x) / 2, (bord[0]!.y + bord[2]!.y) / 2, bord[0]!.z),
});
const aire = (b: readonly PointMiniPlan[]): number => Math.abs(b.reduce((s, p, i) => {
  const q = b[(i + 1) % b.length]!;
  return s + p.x * q.y - q.x * p.y;
}, 0)) / 2;

// Deux pièces au rez, séparées par un mur de 0,2 m, une pièce à l'étage percée d'une trémie.
const liaison = (l: Omit<LiaisonVisite, "source" | "hauteur" | "triangles">): LiaisonVisite => ({ ...l, source: l.id, hauteur: 2, triangles: [] });
const source = donneesPlanVisite({
  degagements: [],
  locaux: [
    local("A", "rez", rectangle(0, 0, 0, 4, 3)),
    local("B", "rez", rectangle(4.2, 0, 0, 4, 3)),
    local("C", "etage", rectangle(0, 0, 3, 8, 6), [rectangle(3, 2, 3, 2, 1)]),
  ],
  liaisons: [
    liaison({ id: "porte", genre: "baie", de: "A", vers: "B", chemin: [v3(4, 1, 0), v3(4.2, 1, 0)] }),
    liaison({ id: "escalier", genre: "escalier", de: "B", vers: "C", chemin: [v3(8, 1, 0), v3(6.5, 1, 1.5), v3(5.5, 1, 3)] }),
    liaison({ id: "perdu", genre: "baie", de: "A", vers: "absent", chemin: [v3(0, 1, 0), v3(-0.2, 1, 0)] }),
  ],
}, [{ id: "rez", nom: "Rez", rang: 0 }, { id: "etage", nom: "Étage", rang: 1 }], (id) => `Pièce ${id}`);
const rez = planDuNiveau(source, "rez")!;
const etage = planDuNiveau(source, "etage")!;

describe("Mini-plan de la visite", () => {
  it("trace le contour des pièces du niveau demandé, et d'elles seules", () => {
    expect(rez.locaux.map((p) => p.nom)).toEqual(["Pièce A", "Pièce B"]);
    expect(rez.locaux[0]!.contours).toHaveLength(1);
    expect(rez.locaux[0]!.contours[0]).toHaveLength(4);
    expect(aire(rez.locaux[0]!.contours[0]!)).toBeCloseTo(12, 9);
    expect(planDuNiveau(source, "cave")).toBeNull();
  });

  it("garde le trou d'une pièce comme une boucle à part", () => {
    expect(etage.locaux[0]!.contours.map(aire).sort((a, b) => a - b).map((x) => +x.toFixed(6))).toEqual([2, 48]);
  });

  it("place les portes au milieu et l'escalier au point du niveau montré, avec le niveau atteint", () => {
    expect(rez.passages).toEqual([
      { id: "porte", genre: "baie", depuis: "A", vers: "B", versNiveau: null, point: { x: 4.1, y: 1 } },
      { id: "escalier", genre: "escalier", depuis: "B", vers: "C", versNiveau: "etage", point: { x: 8, y: 1 } },
    ]);
    expect(etage.passages).toEqual([
      { id: "escalier", genre: "escalier", depuis: "C", vers: "B", versNiveau: "rez", point: { x: 5.5, y: 1 } },
    ]);
  });

  it("dessine un dégagement et l'inclut dans le cadrage, sans nom ni pièce de plus", () => {
    const contours = [rectangle(0, 3.2, 0, 8.2, 1.5)];
    const p = planDuNiveau({ ...source, degagements: [{ id: "sol", niveau: "rez", contours }],
      passages: [{ id: "sans-porte", genre: "libre", de: "A", vers: "sol", point: { x: 2, y: 3.1 }, pointVers: { x: 2, y: 3.1 } }] }, "rez")!;
    expect(p.degagements).toEqual([contours]);
    expect(p.locaux.map((l) => l.id)).toEqual(["A", "B"]);
    expect(p.passages).toEqual([{ id: "sans-porte", genre: "libre", depuis: "A", vers: "sol", versNiveau: null, point: { x: 2, y: 3.1 } }]);
    expect(cadrerPlan(p, 100, 47, 0)!.echelle).toBeCloseTo(10, 9);
    expect(etage.degagements).toEqual([]);
  });

  it("cadre le plan dans la zone, haut du dessin en haut", () => {
    const c = cadrerPlan(rez, 184, 120, 10)!;
    expect(c.echelle).toBeCloseTo(20, 9);
    expect(c.versEcran({ x: 0, y: 1.5 }).x).toBeCloseTo(10, 9);
    expect(c.versEcran({ x: 0, y: 3 }).y).toBeLessThan(c.versEcran({ x: 0, y: 0 }).y);
    expect(cadrerPlan(rez, 20, 120, 10)).toBeNull();
  });

  it("tourne la flèche du visiteur dans le sens de l'écran", () => {
    const { cap } = cadrerPlan(rez, 184, 120, 10)!;
    expect(cap({ x: 0, y: 1 })).toBeCloseTo(0, 9);
    expect(cap({ x: 2, y: 0 })).toBeCloseTo(90, 9);
    expect(cap({ x: -1, y: 0 })).toBeCloseTo(-90, 9);
    expect(cap({ x: 0, y: 0 })).toBeNull();
  });

  it("redresse un bâtiment dessiné de biais : même cadrage, même flèche", () => {
    const biais = -0.6, cos = Math.cos(biais), sin = Math.sin(biais);
    const tourner = (p: PointMiniPlan) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
    const penche = { ...source, locaux: source.locaux.map((l) => ({ ...l, centre: tourner(l.centre), contours: l.contours.map((b) => b.map(tourner)) })) };
    expect(orientationDominante(source)).toBeCloseTo(0, 9);
    const angle = orientationDominante(penche);
    expect(angle).toBeCloseTo(biais, 9);
    const plan = planDuNiveau(penche, "rez")!;
    const droit = cadrerPlan(rez, 184, 120, 10)!, c = cadrerPlan(plan, 184, 120, 10, angle)!;
    expect(c.echelle).toBeCloseTo(droit.echelle, 9);
    const attendu = droit.versEcran({ x: 1, y: 2 }), obtenu = c.versEcran(tourner({ x: 1, y: 2 }));
    expect(obtenu.x).toBeCloseTo(attendu.x, 9);
    expect(obtenu.y).toBeCloseTo(attendu.y, 9);
    expect(c.cap(tourner({ x: 0, y: 1 }))).toBeCloseTo(0, 9);
  });

  it("tourne d'un quart de tour quand la zone est plus haute que large, le même pour tous les étages", () => {
    const bas = { ...source, locaux: source.locaux.filter((l) => l.niveau === "rez") };
    expect(angleDuPlan(bas, 400, 200)).toBeCloseTo(0, 9);
    expect(angleDuPlan(bas, 200, 400)).toBeCloseTo(Math.PI / 2, 9);
    expect(angleDuPlan(source, 200, 200)).toBeCloseTo(0, 9);
  });
});
