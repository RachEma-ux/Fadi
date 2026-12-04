import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { ajouterRectangle, familleSimple, modeleVide, modifierAnnotations, peindreFaces, pousserTirer, v3 } from "@parcours/sandbox-planche-model";
import { echellePoche, famillePoche } from "./poche-coupe";
import { OPTIONS_AFFICHAGE_DEFAUT, VuePlanche } from "./vue-planche";

const coupe = { id: "c1", nom: "Coupe active", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0), demiU: 4, demiW: 4, actif: true, inverse: false };

function boiteCoupee(motif: "présent" | "absent" | "orphelin", actif = true) {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const id = Object.keys(sol.racine.faces)[0]!;
  const volume = pousserTirer(sol, id, sol.racine.faces[id]!.normale.z > 0 ? 2 : -2).modele;
  const peint = peindreFaces(volume, Object.keys(volume.racine.faces), "m1").modele;
  return modifierAnnotations(peint, (a) => {
    a.plansDeCoupe.c1 = { ...coupe, actif };
    a.materiaux.m1 = { id: "m1", nom: "Matière d’essai", couleur: "#808080", ...(motif === "absent" ? {} : { motif: "h1" }) };
    if (motif === "présent") a.motifs.h1 = {
      id: "h1", nom: "Croisé", source: { genre: "saisie" },
      familles: [familleSimple(0, 2), { angle: 90, x0: 1, y0: 2, dx: 0.5, dy: 4, tirets: [1, -0.5] }],
    };
  }).modele;
}

// L'entrée de coupe active réelle ; seul WebGL/canvas est substitué (maillages, matières et plans THREE réels).
function vueEssai(modele: ReturnType<typeof boiteCoupee>) {
  const groupeCoupe = new THREE.Group();
  const moteur = { clippingPlanes: [] as THREE.Plane[] };
  const v = Object.create(VuePlanche.prototype) as VuePlanche;
  Object.assign(v, {
    modele, groupeCoupe, moteur, options: OPTIONS_AFFICHAGE_DEFAUT, rappels: {}, denominateurPoche: echellePoche(), rendre: vi.fn(),
  });
  v["majCoupe"](modele);
  const maillages = () => groupeCoupe.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  return { v, moteur, maillages };
}

function uniformes(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>) {
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <uv_vertex>", fragmentShader: "#include <color_fragment>" };
  mesh.material.onBeforeCompile(shader as Parameters<THREE.MeshBasicMaterial["onBeforeCompile"]>[0], {} as THREE.WebGLRenderer);
  return shader.uniforms;
}

describe("F10 — poché de la coupe 3D active", () => {
  it("pose un aplat et toutes les familles, sans perdre le plan coupant ni dupliquer la géométrie", () => {
    const { maillages, moteur } = vueEssai(boiteCoupee("présent"));
    const [aplat, horizontale, verticale] = maillages();
    expect(moteur.clippingPlanes).toHaveLength(1);
    expect(maillages()).toHaveLength(3);
    expect(horizontale!.geometry).toBe(aplat!.geometry);
    expect(verticale!.geometry).toBe(aplat!.geometry);
    expect(aplat!.geometry.getAttribute("position").count).toBe(6);
    expect(uniformes(horizontale!).pochePas?.value).toBeCloseTo(0.1);
    expect(uniformes(verticale!).pochePas?.value).toBeCloseTo(0.2);
    expect(uniformes(verticale!).pocheDirection?.value).toEqual(expect.objectContaining({ y: 1 }));
  });

  it("rappelle l’échelle de la scène, sans conserver les anciens maillages, puis revient au repli 1:50", () => {
    const { v, maillages } = vueEssai(boiteCoupee("présent"));
    const dispose = vi.spyOn(maillages()[0]!.geometry, "dispose");
    v.poserEchellePoche(100);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(uniformes(maillages()[1]!).pochePas?.value).toBeCloseTo(0.2);
    expect(uniformes(maillages()[2]!).pochePas?.value).toBeCloseTo(0.4);
    v.poserEchellePoche();
    expect(uniformes(maillages()[1]!).pochePas?.value).toBeCloseTo(0.1);
    expect([NaN, Infinity, 0, -10].map(echellePoche)).toEqual([50, 50, 50, 50]);
  });

  it("considère l’origine, le glissement et la période des tirets en millimètres papier", () => {
    const f = famillePoche({ angle: 90, x0: 1, y0: 2, dx: 2, dy: -3, tirets: [1, -0.5, 0] }, 100);
    expect(f.origine.toArray()).toEqual([0.1, 0.2]);
    expect(f.direction.y).toBeCloseTo(1);
    expect(f.pas).toBeCloseTo(0.3);
    expect(f.glissement).toBeCloseTo(0.2);
    expect(f.tirets[2]).toBeCloseTo(0.005);
    expect(f.periode).toBeCloseTo(0.31);
  });

  it("ne poche pas un plan inactif et garde l'aplat gris si le motif manque", () => {
    const inactive = vueEssai(boiteCoupee("présent", false));
    expect(inactive.moteur.clippingPlanes).toHaveLength(0);
    expect(inactive.maillages()).toHaveLength(0);
    for (const m of ["absent", "orphelin"] as const) {
      const { maillages } = vueEssai(boiteCoupee(m));
      expect(maillages()).toHaveLength(1);
      expect(maillages()[0]!.material.color.getHex()).toBe(0xd9d9d9);
    }
  });
});
