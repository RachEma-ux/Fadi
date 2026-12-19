/** Caméras du lecteur 3D (étape 5, A5b) : point de vue, projection, caméra parallèle. */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ajusterCameraParallele, lirePointDeVue, placerPointDeVue, projeterSurEcran } from "./cameras";

describe("caméras du lecteur", () => {
  it("point de vue arrondi au millimètre, rejoué à l'identique", () => {
    const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    cam.position.set(1.23456, -2.0004, 3);
    const cible = new THREE.Vector3(0.0001, 0, 1.9996);
    const v = lirePointDeVue(cam, cible);
    expect(v).toEqual({ position: { x: 1.235, y: -2, z: 3 }, cible: { x: 0, y: 0, z: 2 } });
    const cam2 = new THREE.PerspectiveCamera();
    const cible2 = new THREE.Vector3();
    placerPointDeVue(cam2, cible2, v);
    expect(lirePointDeVue(cam2, cible2)).toEqual(v);
  });

  it("projection : le point visé tombe au centre ; un point derrière la caméra est hors vue", () => {
    const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
    cam.up.set(0, 0, 1);
    cam.position.set(0, -10, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const c = projeterSurEcran({ x: 0, y: 0, z: 0 }, cam, 200, 100)!;
    expect(c.x).toBeCloseTo(100);
    expect(c.y).toBeCloseTo(50);
    expect(projeterSurEcran({ x: 0, y: -20, z: 0 }, cam, 200, 100)).toBeNull();
  });

  it("caméra parallèle : demi-largeur donnée, hauteur au rapport du canevas", () => {
    const o = new THREE.OrthographicCamera();
    ajusterCameraParallele(o, 10, 400, 200);
    expect([o.left, o.right, o.top, o.bottom]).toEqual([-10, 10, 5, -5]);
  });
});
