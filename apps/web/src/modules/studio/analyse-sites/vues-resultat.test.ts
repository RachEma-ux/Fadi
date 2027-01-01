import { readFileSync } from "node:fs";
import type { OmbresEtude } from "@parcours/domain-model";
import { describe, expect, it } from "vitest";
import { familles, vues } from "./choix";
import { longueurBarre } from "./SceneSoleil";
import { dessinerScene, morceauxCourse, motifVueContour, motifVueFamille, motifVueScene, type SceneSolaire, type VueEtude } from "./vues-resultat";

const ombres: OmbresEtude = {
  repereVertical: "Repère fictif", recepteur: { est: 5, nord: 5, altitude: 100 },
  obstacles: [{ id: "mur", nom: "Mur sud", est: 5, nord: -5, largeur: 8, profondeur: 2, rotation: 20, bas: 100, haut: 110 }],
};
const course = [[80, -2, false], [100, 10, true], [140, 35, true], [180, 40, false], [220, 35, true], [260, 8, true], [280, -3, false]]
  .map(([azimut, hauteur, visible]) => ({ azimut, hauteur, visible }) as { azimut: number; hauteur: number; visible: boolean });
const scene: SceneSolaire = { ombres, course, soleil: { azimut: 180, hauteur: 40 } };
const fige = <T,>(v: T): T => { if (v && typeof v === "object") { Object.values(v).forEach(fige); Object.freeze(v); } return v; };

describe("neuf vues d'un même résultat", () => {
  it.each(vues)("%s se dessine sans modifier la scène, dans son cadre", vue => {
    const dessin = dessinerScene(fige(scene), vue, 150)!;
    expect(motifVueScene(vue, scene)).toBeNull();
    const [x, y, l, h] = dessin.cadre;
    expect(dessin.traces.length).toBeGreaterThan(2);
    expect(dessin.traces.flatMap(t => t.points.flat()).every(Number.isFinite)).toBe(true);
    if (vue !== "Visite virtuelle") for (const [px, py] of dessin.traces.flatMap(t => t.points)) {
      expect(px >= x && px <= x + l && py >= y && py <= y + h).toBe(true);
    }
    expect(dessin.traces.some(t => t.obstacle === "mur")).toBe(true);
  });
  it("la barre d'échelle n'existe que là où un mètre a partout la même longueur", () => {
    const avec = vues.filter(vue => dessinerScene(scene, vue, 150)!.metre !== null);
    expect(avec).toEqual(["Plan 2D", "Coupe", "Façade"]);
    expect([longueurBarre(1, 240), longueurBarre(2, 30), longueurBarre(1, 8)]).toEqual([50, 2, 2]);
  });
  it("sans obstacle, les vues qui en demandent un disent leur motif ; les autres montrent la course", () => {
    const seule: SceneSolaire = { ...scene, ombres: null };
    expect(vues.filter(vue => motifVueScene(vue, seule) === "obstacles")).toEqual(["Coupe", "Éclaté", "Empilement", "Rayons X", "Façade"]);
    expect(dessinerScene(seule, "Coupe", 0)).toBeNull();
    expect(dessinerScene(seule, "Perspective", 150)!.traces.some(t => t.trait === "course")).toBe(true);
  });
  it("la coupe demande un soleil levé", () => {
    expect(motifVueScene("Coupe", { ...scene, soleil: null })).toBe("soleil");
    expect(motifVueScene("Coupe", { ...scene, soleil: { azimut: 10, hauteur: -4 } })).toBe("soleil");
  });
  it("la course cachée change de trait sans laisser de trou, et la nuit la coupe", () => {
    expect(morceauxCourse(course).map(m => [m.cachee, m.points.map(p => p.azimut)])).toEqual([
      [false, [100, 140]], [true, [140, 180]], [false, [180, 220, 260]],
    ]);
    expect(morceauxCourse(course.map(p => ({ ...p, visible: null }))).map(m => m.cachee)).toEqual([false]);
  });
  it("dessiner n'emploie aucun calcul solaire ni aucune lecture (STU-268)", () => {
    for (const fichier of ["./vues-resultat.ts", "./SceneSoleil.tsx"]) {
      const imports = [...readFileSync(new URL(fichier, import.meta.url), "utf8").matchAll(/^import (?!type).*from "(.+)";$/gm)].map(m => m[1]);
      expect(imports.filter(i => /soleil$|core-geometry|course-affichage|lib\/api|client/.test(i!))).toEqual([]);
    }
  });
});

describe("autres familles", () => {
  it("chaque famille se lit en Plan 2D ; ailleurs, elle dit pourquoi elle ne se dessine pas", () => {
    expect(familles.map((_, i) => motifVueFamille(i, "Plan 2D"))).toEqual(familles.map(() => null));
    const par = (vue: VueEtude) => familles.map((_, i) => motifVueFamille(i, vue));
    expect(par("Coupe").slice(0, 13)).toEqual([null, "valeurs", null, "valeurs", "valeurs", "valeurs", "valeurs", "valeurs", null, null, "champ", "valeurs", "valeurs"]);
    expect(motifVueFamille(2, "Rayons X")).toBe("profil");
  });
  it("le contour d'une zone se dessine à plat ou de biais", () => {
    expect(vues.filter(vue => motifVueContour(vue) === null)).toEqual(["Plan 2D", "Axonométrie"]);
  });
});
