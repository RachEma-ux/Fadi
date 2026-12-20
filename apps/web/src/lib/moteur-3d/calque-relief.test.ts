import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CalqueRelief } from "./calque-relief";
import { maillerTerrain } from "./terrain-multiechelle";

function tuilesTemoin() {
  const grille = Array.from({ length: 2 }, (_, y) => Array.from({ length: 3 }, (_, x) =>
    ({ x: 2_500_000 + x * .125, y: 1_100_000 + y * .125, z: x + y })));
  const resultat = maillerTerrain(grille, {
    cellulesParTuile: 1,
    tuiles: [{ colonne: 0, ligne: 0, pas: 1 }, { colonne: 1, ligne: 0, pas: 1 }],
  }, grille.length * grille[0]!.length);
  if (!resultat.ok) throw new Error(resultat.motif);
  return resultat.tuiles;
}

describe("A10 · relief dans les scènes existantes", () => {
  it("garde les mêmes coordonnées projet dans les deux scènes et des sommets GPU proches de l'ancre", () => {
    const tuiles = tuilesTemoin();
    const atelier = new THREE.Scene();
    const planche = new THREE.Scene();
    const couches = [new CalqueRelief(atelier), new CalqueRelief(planche)];
    try {
      for (const couche of couches) couche.poser(tuiles);
      for (const scene of [atelier, planche]) {
        expect(scene.children).toHaveLength(1);
        const mesh = scene.children[0] as THREE.Mesh;
        const position = mesh.geometry.getAttribute("position");
        const indices = mesh.geometry.getIndex();
        expect(mesh.position.toArray()).toEqual([2_500_000, 1_100_000, 0]);
        expect(indices?.count).toBe(12);
        const monde: number[][] = [];
        for (let i = 0; i < position.count; i++) {
          const p = new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i));
          expect(Math.abs(p.x)).toBeLessThan(1);
          expect(Math.abs(p.y)).toBeLessThan(1);
          monde.push(mesh.localToWorld(p).toArray());
        }
        const attendus = tuiles.flatMap(({ positions }) =>
          Array.from({ length: positions.length / 3 }, (_, i) => Array.from(positions.slice(i * 3, i * 3 + 3))));
        expect(monde).toEqual(attendus);
        expect(monde.filter(([x, y]) => x === 2_500_000.125 && y === 1_100_000)).toHaveLength(2);
      }
    } finally {
      for (const couche of couches) couche.liberer();
    }
  });

  it("garde les ressources sur entrée identique et libère immédiatement chaque remplacement", () => {
    const scene = new THREE.Scene();
    const couche = new CalqueRelief(scene);
    const tuiles = tuilesTemoin();
    couche.poser(tuiles);
    const premier = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    let liberees = 0;
    premier.geometry.addEventListener("dispose", () => liberees++);
    premier.material.addEventListener("dispose", () => liberees++);
    expect(couche.poser(tuiles)).toBe(false);
    expect(liberees).toBe(0);
    expect(couche.poser([...tuiles])).toBe(true);
    expect(liberees).toBe(2);
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0]).not.toBe(premier);
    const dernier = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    dernier.geometry.addEventListener("dispose", () => liberees++);
    dernier.material.addEventListener("dispose", () => liberees++);
    expect(couche.poser(null)).toBe(true);
    couche.liberer();
    expect(scene.children).toHaveLength(0);
    expect(liberees).toBe(4);
  });
});
