import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { type PoseCamera, memePose, poseIntermediaire, progressionTransition } from "./transition-camera";

function pose(position: [number, number, number], cible: [number, number, number], champ = 35, parallele = false): PoseCamera {
  const c = new THREE.PerspectiveCamera(champ);
  c.up.set(0, 0, 1);
  c.position.set(...position);
  c.lookAt(...cible);
  return { position: c.position.clone(), cible: new THREE.Vector3(...cible), orientation: c.quaternion.clone(), champ, parallele, verticales: 0 };
}
const demiHauteur = (p: PoseCamera) => p.position.distanceTo(p.cible) * Math.tan((p.champ * Math.PI) / 360);

describe("transition entre scènes", () => {
  it("part et arrive exactement, sans dépasser", () => {
    const a = pose([9, -12, 7], [0, 0, 0]);
    const b = pose([-4, 20, 3], [2, 2, 1], 50);
    expect(poseIntermediaire(a, b, 0)).toBe(a);
    expect(poseIntermediaire(a, b, 1)).toBe(b);
    expect([progressionTransition(-1), progressionTransition(0), progressionTransition(0.5), progressionTransition(1), progressionTransition(3)]).toEqual([0, 0, 0.5, 1, 1]);
    expect(memePose(poseIntermediaire(a, b, 1e-9), a)).toBe(true);
    expect(memePose(a, b)).toBe(false);
  });

  it("tourne autour du bâtiment : ni hauteur ni distance perdues entre deux façades opposées", () => {
    const a = pose([0.001, -20, 10], [0, 0, 0]);
    const b = pose([0, 20, 10], [0, 0, 0]);
    for (const k of [0.25, 0.5, 0.75]) {
      const p = poseIntermediaire(a, b, k);
      expect(p.position.length()).toBeCloseTo(Math.hypot(20, 10), 3);
      expect(p.position.z).toBeCloseTo(10, 2);
    }
  });

  it("vise toujours la cible du moment", () => {
    const p = poseIntermediaire(pose([9, -12, 7], [0, 0, 0]), pose([-4, 20, 3], [2, 2, 1], 50), 0.4);
    const devant = new THREE.Vector3(0, 0, -1).applyQuaternion(p.orientation);
    expect(devant.dot(p.cible.clone().sub(p.position).normalize())).toBeCloseTo(1, 9);
  });

  it("rejoint une vue parallèle (1°) sans saut de taille", () => {
    const a = pose([0, -20, 0], [0, 0, 0], 35);
    const d = (20 * Math.tan((35 * Math.PI) / 360)) / Math.tan(Math.PI / 360);
    const b = pose([0, -d, 0], [0, 0, 0], 1, true);
    for (const k of [0.1, 0.5, 0.9]) {
      const p = poseIntermediaire(a, b, k);
      expect(demiHauteur(p)).toBeCloseTo(demiHauteur(a), 6);
      expect(p.parallele).toBe(false);
      expect(p.champ).toBeLessThan(35);
      expect(p.champ).toBeGreaterThan(1);
    }
  });
});
