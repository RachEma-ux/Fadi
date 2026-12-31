import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { rangVersion, suivreAllegement, versionsDe } from "./allegement";

beforeAll(() => MeshoptSimplifier.ready);
const simplifier = MeshoptSimplifier.simplify as Parameters<typeof versionsDe>[1];
/** Sphère à facettes, telle que la Planche publie ses surfaces courbes : aucun sommet commun entre faces. */
const facettes = (rayon: number) => {
  const g = new THREE.SphereGeometry(rayon, 64, 48).toNonIndexed();
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  return g;
};
const scene = (n: number) => {
  const racine = new THREE.Group(), g = facettes(0.5), m = new THREE.MeshStandardMaterial();
  for (let i = 0; i < n; i++) racine.add(new THREE.Mesh(g, m)).children[i]!.position.set(0, 0, -20 * i);
  racine.updateMatrixWorld(true);
  return racine;
};
const triangles = (o: THREE.Object3D) => (o as THREE.Mesh).geometry.getAttribute("position").count / 3;

describe("détail selon la distance", () => {
  it("chaque version tient dans l'écart annoncé, garde ses faces tournées vers le dehors et pèse moins", () => {
    const v = versionsDe(facettes(0.5), simplifier);
    expect(v.length).toBeGreaterThan(3);
    v.forEach(({ geometrie: g, ecart }, i) => {
      if (i === 0) return;
      const p = g.getAttribute("position"), n = g.getAttribute("normal"), lire = (a: typeof p, k: number) => new THREE.Vector3().fromBufferAttribute(a, k);
      expect(ecart).toBeGreaterThan(v[i - 1]!.ecart);
      expect(p.count).toBeLessThan(v[i - 1]!.geometrie.getAttribute("position").count * 0.61);
      for (let k = 0; k < p.count; k += 3) {
        const [a, b, c] = [lire(p, k), lire(p, k + 1), lire(p, k + 2)], centre = a.clone().add(b).add(c).divideScalar(3);
        // La sphère à facettes d'origine s'écarte elle-même de 2 mm de la sphère vraie.
        expect(0.5 - centre.length()).toBeLessThan(ecart + 0.002);
        expect(b.sub(a).cross(c.sub(a)).dot(centre)).toBeGreaterThan(0);
        expect(lire(n, k).dot(centre)).toBeGreaterThan(0);
      }
    });
  });
  it("deux seuils : une version ne revient pas tant que l'écart reste sous le pixel", () => {
    const e = [0, 0.01, 0.05];
    expect([10, 60, 80, 99, 101, 80, 13].reduce<number[]>((l, px) => [...l, rangVersion(e, px, l.at(-1) ?? 0)], [])).toEqual([2, 1, 1, 1, 0, 0, 2]);
  });
  it("une boîte ne s'allège pas : elle garde sa forme exacte", () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    expect(versionsDe(g, simplifier)).toEqual([{ geometrie: g, ecart: 0 }]);
  });
  it("de près exact, de loin allégé, à moins d'un pixel ; un rayon touche toujours la forme exacte", async () => {
    const racine = scene(6), camera = new THREE.PerspectiveCamera(50, 1.5, 0.05, 2000), a = (await suivreAllegement(racine))!;
    camera.position.set(0, 0, 1.2);
    for (let i = 0; i < 4; i++) a.ajuster(camera, 900);
    const n = racine.children.map(triangles);
    expect(n[0]).toBe(6016);
    expect(n.slice(1).every((x, i) => x < 3700 && x <= n[i]!)).toBe(true);
    expect(n[5]).toBeLessThan(700);
    expect(a.retires()).toBe(6 * 6016 - n.reduce((x, y) => x + y));
    const rayon = new THREE.Raycaster(new THREE.Vector3(0.13, 0.21, -90), new THREE.Vector3(0, 0, -1)), exact = new THREE.Mesh(facettes(0.5));
    exact.position.z = -100;
    exact.updateMatrixWorld(true);
    const [touche, attendu] = [rayon.intersectObject(racine.children[5]!)[0]!, rayon.intersectObject(exact)[0]!];
    expect([touche.faceIndex, touche.distance]).toEqual([attendu.faceIndex, attendu.distance]);
    expect(triangles(racine.children[5]!)).toBe(n[5]);
    // Un objet que l'hôte rapproche redevient exact, sans attendre une autre image.
    racine.children[5]!.position.set(0, 0, 0);
    a.ajuster(camera, 900);
    expect(triangles(racine.children[5]!)).toBe(6016);
    a.liberer();
    expect(racine.children.map(triangles)).toEqual(Array(6).fill(6016));
  });
  it("un maillage déplacé après coup se juge là où il est", async () => {
    const racine = scene(6), camera = new THREE.PerspectiveCamera(50, 1.5, 0.05, 2000), a = (await suivreAllegement(racine))!;
    camera.position.set(0, 0, 1.2);
    racine.children[5]!.position.z = 0;
    racine.children[0]!.position.z = -100;
    racine.updateMatrixWorld(true);
    for (let i = 0; i < 4; i++) a.ajuster(camera, 900);
    expect(triangles(racine.children[5]!)).toBe(6016);
    expect(triangles(racine.children[0]!)).toBeLessThan(700);
  });
  it("une scène légère, texturée ou transparente ne charge rien", async () => {
    expect(await suivreAllegement(scene(3))).toBeNull();
    const r = scene(6);
    r.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.setValues({ transparent: true }));
    expect(await suivreAllegement(r)).toBeNull();
  });
});
