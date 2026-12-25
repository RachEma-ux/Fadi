import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { preparerReflet } from "./ciel-reflets";

describe("reflets du lecteur de présentation (X-359)", () => {
  it("trouve dans Three.js les textes qu'il remplace : une nouvelle version qui les change se voit ici", () => {
    const mat = new THREE.MeshStandardMaterial();
    preparerReflet(mat);
    const s = { fragmentShader: "#include <lights_fragment_maps>\n#include <opaque_fragment>" };
    mat.onBeforeCompile(s as never, null as never);
    expect(THREE.ShaderChunk.lights_fragment_maps).toContain("iblIrradiance += getIBLIrradiance( geometryNormal );");
    expect(THREE.ShaderChunk.lights_fragment_maps).toContain("vec3 lightMapIrradiance = ");
    expect(s.fragmentShader).not.toContain("iblIrradiance += ");
    expect(s.fragmentShader).toContain("radiance *= mix(");
    expect(s.fragmentShader).toContain("float couvre = ");
    for (const morceau of ["#include <lights_fragment_maps>", "#include <opaque_fragment>"]) expect(THREE.ShaderLib.standard.fragmentShader).toContain(morceau);
  });
});
