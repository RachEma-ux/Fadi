import * as THREE from "three";
import { expect, it } from "vitest";
import { distanceAuTrait, extremites, plansDesSegments, traits } from "./lignes";

const voie = { positions: [0, 0, 2, 10, 0, 2, 10, 5, 4], segments: [0, 1, 1, 2] };

it("suit les segments dans l'ordre ; un segment à niveau partage la profondeur de son plan, un segment en pente garde la sienne", () => {
  const points = extremites([voie]);
  expect(Array.from(points)).toEqual([0, 0, 2, 10, 0, 2, 10, 0, 2, 10, 5, 4]);
  expect(Array.from(plansDesSegments(points))).toEqual([0, 0, 1, 2, 0, 0, 0, 0]);
});

it("touché à côté de son axe, un trait à niveau a la distance de la surface du même niveau", () => {
  const trait = traits([voie], "#173b43", 1);
  trait.position.z = 3;
  trait.updateMatrixWorld();
  const rayon = new THREE.Ray(new THREE.Vector3(4, 1, 105), new THREE.Vector3(0, 0, -1));
  expect(distanceAuTrait(rayon, trait, 0, 99.9)).toBe(100);
  expect(distanceAuTrait(rayon, trait, 1, 99.9)).toBe(99.9);
  // Regard horizontal : le rayon ne rencontre pas le plan, la distance reçue est gardée.
  expect(distanceAuTrait(new THREE.Ray(rayon.origin, new THREE.Vector3(1, 0, 0)), trait, 0, 7)).toBe(7);
});
