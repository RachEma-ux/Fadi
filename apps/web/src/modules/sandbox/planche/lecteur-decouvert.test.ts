import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { eclairageLecteur } from "@parcours/sandbox-planche-model";
import { preparerReflet } from "./ciel-reflets";
import { preparerDecouvert } from "./lecteur-decouvert";

const dessine = (accepte = true) => {
  const couches: number[] = [];
  const r = {
    extensions: { has: () => accepte }, getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, getRenderTarget: () => null, setClearColor: vi.fn(), clear: vi.fn(),
    setRenderTarget: (_c: unknown, k?: number) => void (k !== undefined && couches.push(k)), render: vi.fn(),
  };
  return { r: r as unknown as THREE.WebGLRenderer, rendus: r.render, couches };
};
const ecl = eclairageLecteur(true, { x: 0.3, y: -0.5, z: 0.8 });
function maison() {
  const racine = new THREE.Group(), coupe = new THREE.Plane(), mat = new THREE.MeshStandardMaterial();
  mat.clippingPlanes = [coupe];
  preparerReflet(mat);
  const etage = new THREE.Group();
  etage.userData = { calque: "c1" };
  const sol = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 4), mat), dalle = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 4), mat);
  dalle.position.y = 3;
  etage.add(dalle);
  racine.add(sol, etage);
  return { racine, sol, dalle, mat, coupe };
}
const calqueDe = (o: THREE.Object3D) => o.parent?.userData["calque"] as string | undefined;

describe("pièces découvertes par un calque animé", () => {
  it("une carte par calque et une pour le reste ; chaque objet suit la sienne, la coupe d'étage reste partagée", () => {
    const { racine, sol, dalle, mat, coupe } = maison(), { r, rendus, couches } = dessine();
    expect(preparerDecouvert(r, racine, ["c1"], calqueDe, ecl, 15)).not.toBeNull();
    expect(couches).toEqual([0, 1]);
    expect(rendus).toHaveBeenCalledTimes(2);
    expect(sol.material).not.toBe(mat);
    expect(sol.material).not.toBe(dalle.material);
    for (const m of [sol, dalle]) expect((m.material as THREE.Material).clippingPlanes![0]).toBe(coupe);
  });

  it("la lumière corrigée entre dans le calcul de Three.js, avec le raccord des reflets", () => {
    const { racine, sol, dalle } = maison(), { r } = dessine();
    const d = preparerDecouvert(r, racine, ["c1"], calqueDe, ecl, 15)!;
    const compiler = (m: THREE.Mesh) => {
      const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      (m.material as THREE.Material).onBeforeCompile(s as never, r);
      return s;
    };
    const s = compiler(sol);
    expect(s.vertexShader).toContain("fadiPoint = (modelMatrix");
    expect(s.fragmentShader.match(/lightMapIrradiance = mix\(/g)).toHaveLength(1);
    expect(s.fragmentShader).toContain("float ici = luminance( lightMapIrradiance )");
    expect([s.uniforms["fadiSoi"]!.value, compiler(dalle).uniforms["fadiSoi"]!.value]).toEqual([0, 1]);
    d.suivre((id) => (id === "c1" ? { visible: false, decalageM: 6 } : undefined), 2);
    expect([s.uniforms["fadiDecalage"]!.value, s.uniforms["fadiCache"]!.value, s.uniforms["fadiClarte"]!.value]).toEqual([[0, 6], [0, 1], 2]);
  });

  it("sans calque, avec trop de calques ou sur un appareil qui ne sait pas dessiner ces cartes : rien ne change", () => {
    const { racine, sol, mat } = maison();
    expect(preparerDecouvert(dessine().r, racine, [], calqueDe, ecl, 15)).toBeNull();
    expect(preparerDecouvert(dessine().r, racine, Array.from({ length: 16 }, (_x, i) => `c${i}`), calqueDe, ecl, 15)).toBeNull();
    expect(preparerDecouvert(dessine(false).r, racine, ["c1"], calqueDe, ecl, 15)).toBeNull();
    expect(sol.material).toBe(mat);
  });
});
