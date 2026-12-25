import { describe, expect, it } from "vitest";
import { type PointDeVue, angleFaceCamera, definitionsFaceCamera, objetFaceCamera } from "./face-camera.js";
import { type Id, type Modele, ajouterFaceContour, contexte, copier, grouper, modeleVide, tourner } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { viser } from "./outils/selection.js";
import { v3 } from "./vecteur.js";

const DEG = Math.PI / 180;
/** Panneau debout de 2 m sur 1 m, dans le plan rouge et bleu, centré en (10, 0) ; son origine reste celle du dessin. */
function silhouette(faceCamera = true): { m: Modele; id: Id; def: Id } {
  const f = ajouterFaceContour(modeleVide(), [v3(9.5, 0, 0), v3(10.5, 0, 0), v3(10.5, 0, 2), v3(9.5, 0, 2)], v3(0, -1, 0)).modele;
  const g = grouper(f, [...Object.keys(f.racine.faces), ...Object.keys(f.racine.aretes)], { genre: "composant", nom: "Silhouette", ...(faceCamera ? { faceCamera } : {}) });
  return { m: g.modele, id: g.occurrence, def: contexte(g.modele).occurrences[g.occurrence]!.definition };
}
const de = (x: number, y: number, z = 1.7): PointDeVue => ({ position: v3(x, y, z), direction: v3(0, 1, 0), haut: v3(0, 0, 1) });
/** Bords gauche et droite du panneau affiché, au sol. */
const pied = (m: Modele, camera?: PointDeVue) => {
  const pts = geometrieVisible(m, camera ? { camera } : {}).faces[0]!.exterieur.filter((p) => p.z < 1e-9);
  return pts.map((p) => [Number(p.x.toFixed(6)) + 0, Number(p.y.toFixed(6)) + 0]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
};

describe("PL1-210 : composant toujours face à la caméra", () => {
  it("devant, il ne tourne pas ; de côté, il montre sa face avant ; sans caméra, sa place réelle", () => {
    const { m, id } = silhouette();
    expect(pied(m)).toEqual([[9.5, 0], [10.5, 0]]);
    expect(pied(m, de(10, -20))).toEqual([[9.5, 0], [10.5, 0]]);
    expect(pied(m, de(30, 0))).toEqual([[10, -0.5], [10, 0.5]]);
    const f = geometrieVisible(m, { camera: de(30, 0) }).faces[0]!;
    expect(Math.abs(f.normale.x)).toBeCloseTo(1, 9);
    // La droite du dessin reste à droite de l'écran : vue depuis l'est, la droite est au nord.
    const M = objetFaceCamera(m, [id])!;
    expect(M.centre).toEqual(v3(10, 0, 1));
    expect(angleFaceCamera(M, de(30, 0)) / DEG).toBeCloseTo(90, 9);
    expect(angleFaceCamera(M, de(-30, 0)) / DEG).toBeCloseTo(-90, 9);
  });

  it("en projection parallèle il suit la direction ; à l'aplomb, le bas de l'écran ; à plat, il ne tourne pas", () => {
    const { m, id } = silhouette();
    const M = objetFaceCamera(m, [id])!;
    expect(angleFaceCamera(M, { direction: v3(-1, 0, 0), haut: v3(0, 0, 1) }) / DEG).toBeCloseTo(90, 9);
    expect(angleFaceCamera(M, { direction: v3(0, 0, -1), haut: v3(-1, 0, 0) }) / DEG).toBeCloseTo(90, 9);
    expect(angleFaceCamera(M, { position: v3(10, 0, 50), direction: v3(0, 0, -1), haut: v3(0, 1, 0) })).toBeCloseTo(0, 9);
    const couche = tourner(m, [id], v3(10, 0, 0), v3(1, 0, 0), 90 * DEG);
    expect(angleFaceCamera(objetFaceCamera(couche.modele, [id])!, de(30, 0))).toBe(0);
  });

  it("deux copies tournent chacune de leur côté ; le reste du dessin et le modèle ne bougent pas", () => {
    const { m, id } = silhouette();
    const deux = copier(m, [id], v3(0, 40, 0)).modele;
    const avant = JSON.stringify(deux);
    const angles = Object.values(deux.racine.occurrences).map((o) => Math.round(angleFaceCamera(objetFaceCamera(deux, [o.id])!, de(30, 20)) / DEG));
    expect(angles.sort((a, b) => a - b)).toEqual([45, 135]);
    geometrieVisible(deux, { camera: de(30, 20) });
    expect(JSON.stringify(deux)).toBe(avant);
    expect(pied(deux, de(10, -20))).toEqual([[9.5, 0], [10.5, 0]]);
    const fixe = silhouette(false).m;
    expect(definitionsFaceCamera(fixe).size).toBe(0);
    expect(geometrieVisible(fixe, { camera: de(30, 0) })).toEqual(geometrieVisible(fixe));
  });

  it("rangé dans un groupe, il tourne encore, même quand le groupe est ouvert ; ouvert lui-même, il garde sa place", () => {
    const { m, id, def } = silhouette();
    const g = grouper(m, [id]);
    expect([...definitionsFaceCamera(g.modele)].sort()).toEqual([def, contexte(g.modele).occurrences[g.occurrence]!.definition].sort());
    const camera = de(30, 0);
    // Deux lectures de suite : la mémoire des objets de la racine ne garde pas l'angle d'avant.
    expect(pied(g.modele, de(10, -20))).toEqual([[9.5, 0], [10.5, 0]]);
    expect(pied(g.modele, camera)).toEqual([[10, -0.5], [10, 0.5]]);
    expect(pied(g.modele, { ...camera, ouvert: [g.occurrence] })).toEqual([[10, -0.5], [10, 0.5]]);
    expect(pied(g.modele, { ...camera, ouvert: [g.occurrence, id] })).toEqual([[9.5, 0], [10.5, 0]]);
  });

  it("imbriqués, l'objet extérieur tourne seul", () => {
    const { m, id } = silhouette();
    const g = grouper(m, [id], { genre: "composant", nom: "Dehors", faceCamera: true });
    expect(pied(g.modele, de(10, 30))).toEqual([[9.5, 0], [10.5, 0]]);
  });

  it("se vise là où il est affiché, plus là où il est rangé ; ouvert, à sa place réelle", () => {
    const { m, id } = silhouette();
    // Caméra à l'est : le bord affiché est à 40 cm au nord de l'axe, où l'objet réel n'a que sa tranche.
    const rayon = { origine: v3(30, 0.4, 1), direction: v3(-1, 0, 0) };
    const vise = (camera?: PointDeVue) => viser(m, rayon, 0.01, undefined, undefined, undefined, camera)?.chemin ?? null;
    expect(vise()).toBeNull();
    expect(vise(de(30, 0))).toEqual([id]);
    expect(vise({ ...de(30, 0), ouvert: [id] })).toBeNull();
  });
});
