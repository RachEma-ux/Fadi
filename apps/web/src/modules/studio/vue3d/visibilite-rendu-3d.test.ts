import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { designer } from "../../../lib/moteur-3d/picking";
import { impactDe, SceneRendu, type EntreeRendu } from "./scene-rendu";
import { rendreVisible3d } from "./visibilite-rendu-3d";

const aspect = { couleur: 0xd8d2c4, mode: "shaded-edges" as const, apparence: false, double: false };

function entree(x: number, id: string, instanciable = false, z = 0, rayon = 0.4): EntreeRendu {
  return {
    id, signature: id, lot: "test", aspect, ...(instanciable ? { instanciable: true as const } : {}),
    geometrie: {
      vertices: [{ x: x - rayon, y: -rayon, z }, { x: x + rayon, y: -rayon, z }, { x, y: rayon, z }],
      triangles: [[0, 1, 2]],
      edges: [[0, 1], [1, 2], [2, 0]],
    },
  };
}

function prisme(x: number, y: number, id: string, instanciable: boolean): Extract<EntreeRendu, { lot: string }> {
  return {
    id, signature: id, lot: "test", aspect, ...(instanciable ? { instanciable: true as const } : {}),
    geometrie: {
      vertices: [
        { x, y, z: 0 }, { x: x + 1, y, z: 0 }, { x: x + 1, y: y + 1, z: 0 }, { x, y: y + 1, z: 0 },
        { x, y, z: 1 }, { x: x + 1, y, z: 1 }, { x: x + 1, y: y + 1, z: 1 }, { x, y: y + 1, z: 1 },
      ],
      triangles: [
        [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4],
        [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]],
    },
  };
}

function appliquerFloat32(matrice: THREE.Matrix4, position: readonly number[]): number[] {
  const e = Float32Array.from(matrice.elements);
  return [0, 1, 2, 3].map((i) => {
    let terme = Math.fround(e[i]! * position[0]!);
    for (let j = 1; j < 4; j++) terme = Math.fround(terme + Math.fround(e[i + j * 4]! * position[j]!));
    return terme;
  });
}

function sommetsDansCanevas(
  camera: THREE.OrthographicCamera, surface: THREE.Mesh, objet: ReturnType<typeof prisme>,
): boolean {
  camera.updateWorldMatrix(true, false);
  surface.updateWorldMatrix(true, false);
  const modeleVue = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, surface.matrixWorld);
  // Le prisme témoin est la forme de référence : sa matrice d’instance est l’identité.
  return objet.geometrie.vertices.some(({ x, y, z }) => {
    const vue = appliquerFloat32(modeleVue, [Math.fround(x), Math.fround(y), Math.fround(z), 1]);
    const clip = appliquerFloat32(camera.projectionMatrix, vue);
    return clip.slice(0, 3).every((axe) => Math.abs(axe) < clip[3]!);
  });
}

function cameraOrthographique(): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
  camera.position.z = 10;
  return camera;
}

function choisir(groupe: THREE.Group, x: number): string | undefined {
  groupe.updateMatrixWorld(true);
  const rayon = new THREE.Raycaster(new THREE.Vector3(x, 0, 10), new THREE.Vector3(0, 0, -1));
  return designer(rayon.intersectObjects(groupe.children, false).filter((h) => h.object instanceof THREE.Mesh).map(impactDe), () => true)?.id;
}

describe("frustum du rendu interactif de Studio 3D", () => {
  it("compacte en ordre les triangles et les arêtes, jusque sur le bord, sans altérer les tables de désignation", () => {
    const groupe = new THREE.Group();
    const rendu = new SceneRendu(groupe, 1);
    rendu.mettreAJour([entree(0, "gauche"), entree(80, "loin"), entree(4.2, "bord")], "rev");
    const surface = groupe.children[0] as THREE.Mesh;
    const lignes = groupe.children[1] as THREE.LineSegments;
    const index = surface.geometry.index!;
    const canonique = Array.from(index.array);
    const camera = cameraOrthographique();
    expect(choisir(groupe, 80)).toBe("loin");
    expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(surface.geometry.drawRange.count).toBe(6);
      expect(Array.from(index.array).slice(0, 6)).toEqual([0, 1, 2, 6, 7, 8]);
      expect(lignes.geometry.drawRange.count).toBe(12);
      expect(Array.from(lignes.geometry.index!.array).slice(0, 12)).toEqual([0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17]);
    })).toBe(2);
    expect(surface.geometry.drawRange.count).toBe(Infinity);
    expect(lignes.geometry.drawRange.count).toBe(Infinity);
    expect(Array.from(index.array)).toEqual(canonique);
    expect(Array.from(lignes.geometry.index!.array)).toEqual(Array.from({ length: 18 }, (_, i) => i));
    expect(choisir(groupe, 80)).toBe("loin");
    rendu.vider();
  });

  it("suit une caméra perspective et un groupe déplacé à la trame suivante", () => {
    const groupe = new THREE.Group();
    groupe.position.x = 50;
    const rendu = new SceneRendu(groupe, 1);
    rendu.mettreAJour([entree(0, "premier"), entree(100, "suivant")], "rev");
    const surface = groupe.children[0] as THREE.Mesh;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(50, 0, 10);
    expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(surface.geometry.drawRange.count).toBe(3);
      expect(Array.from(surface.geometry.index!.array).slice(0, 3)).toEqual([0, 1, 2]);
    })).toBe(1);
    camera.position.x = 150;
    expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(surface.geometry.drawRange.count).toBe(3);
      expect(Array.from(surface.geometry.index!.array).slice(0, 3)).toEqual([3, 4, 5]);
    })).toBe(1);
    camera.position.x = 300;
    expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(groupe.children.every((o) => !o.visible)).toBe(true);
    })).toBe(0);
    expect(groupe.children.every((o) => o.visible)).toBe(true);
    rendu.vider();
  });

  it("restaure des instances et les arêtes après une exception, puis retrouve leurs identifiants", () => {
    const groupe = new THREE.Group();
    const rendu = new SceneRendu(groupe, 1);
    rendu.mettreAJour([entree(80, "loin", true), entree(0, "gauche", true), entree(2, "droite", true)], "rev");
    const surface = groupe.children[0] as THREE.InstancedMesh;
    expect(surface).toBeInstanceOf(THREE.InstancedMesh);
    const attribut = surface.instanceMatrix;
    const matrices = Array.from(attribut.array);
    const lignes = groupe.children[1] as THREE.LineSegments;
    const camera = cameraOrthographique();
    expect(() => rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(surface.count).toBe(2);
      expect(surface.instanceMatrix).toBe(attribut);
      expect(attribut.array[12]).toBeCloseTo(-80);
      expect(attribut.array[28]).toBeCloseTo(-78);
      expect(Array.from(lignes.geometry.index!.array).slice(0, 12)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
      throw new Error("échec du rendu");
    })).toThrow("échec du rendu");
    expect(surface.count).toBe(3);
    expect(Array.from(attribut.array)).toEqual(matrices);
    expect(lignes.geometry.drawRange.count).toBe(Infinity);
    expect(choisir(groupe, 80)).toBe("loin");
    expect(choisir(groupe, 0)).toBe("gauche");
    expect(choisir(groupe, 2)).toBe("droite");
    const cameraLarge = new THREE.OrthographicCamera(-100, 100, 100, -100, 0.1, 100);
    cameraLarge.position.z = 10;
    expect(rendreVisible3d(cameraLarge, 800, 800, [rendu], () => {
      expect(surface.count).toBe(3);
      expect(Array.from(attribut.array)).toEqual(matrices);
    })).toBe(3);
    let libere = false;
    surface.addEventListener("dispose", () => { libere = true; });
    rendu.vider();
    expect(libere).toBe(true);
  });

  it("garde les bornes incertaines et utilise la pleine scène pour une taille indisponible", () => {
    const groupe = new THREE.Group();
    const rendu = new SceneRendu(groupe, 1);
    const inconnue: EntreeRendu = {
      id: "inconnue", signature: "inconnue", lot: "test", aspect, geometrie: { vertices: [], triangles: [], edges: [] },
    };
    rendu.mettreAJour([inconnue, entree(60, "loin")], "rev");
    const camera = cameraOrthographique();
    expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(groupe.children[0]!.visible).toBe(true);
    })).toBe(1);
    expect(rendreVisible3d(camera, 0, 800, [rendu], () => {
      expect((groupe.children[0] as THREE.Mesh).geometry.drawRange.count).toBe(Infinity);
    })).toBeNull();
    rendu.vider();
  });

  it("laisse la coupe proche et lointaine au GPU en projection orthographique et perspective", () => {
    const groupe = new THREE.Group();
    const rendu = new SceneRendu(groupe, 1);
    const proche = Math.fround(9.99);
    rendu.mettreAJour([
      entree(0, "lointain", false, -990),
      entree(0, "proche", false, proche, 0.002),
      entree(2_000, "hors-cadre", false, -990),
    ], "rev");
    const cameras = [
      new THREE.OrthographicCamera(-4, 4, 4, -4, 0.01, 1000),
      new THREE.PerspectiveCamera(45, 1, 0.01, 1000),
    ];
    for (const camera of cameras) {
      // Ces positions placent tour à tour une boîte à la limite CPU du plan lointain et du plan proche.
      for (const position of [10.000001, proche + 0.01 - 1e-7]) {
        camera.position.z = position;
        expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
          const surface = groupe.children[0] as THREE.Mesh;
          expect(surface.geometry.drawRange.count).toBe(6);
        })).toBe(2);
      }
    }
    rendu.vider();
  });

  it.each([-500_000, 0, 500_000])("conserve les sommets Float32 visibles aux quatre bords, à %i m", (pivot) => {
    for (const axe of ["x", "y"] as const) {
      for (const signe of [-1, 1]) {
        for (const decalage of [0.496, 0.512, 0.545]) {
          for (const instanciable of [false, true]) {
            const bord = pivot - (signe < 0 ? 1 : 0);
            const x = axe === "x" ? bord : 0;
            const y = axe === "y" ? bord : 0;
            const temoin = prisme(x, y, "bord", instanciable);
            const groupe = new THREE.Group();
            const rendu = new SceneRendu(groupe, 1);
            rendu.mettreAJour([temoin, prisme(x + 20, y, "loin-x", instanciable), prisme(x, y + 20, "loin-y", instanciable)], "rev");
            const surface = groupe.children[0] as THREE.Mesh;
            expect(surface instanceof THREE.InstancedMesh).toBe(instanciable);
            const camera = new THREE.OrthographicCamera(-0.51, 0.51, 0.51, -0.51, 0.1, 100);
            camera.position.set(0.5, 0.5, 10);
            camera.position[axe] = pivot - signe * decalage;
            const visible = sommetsDansCanevas(camera, surface, temoin);
            expect(visible).toBe(decalage === 0.496 || (decalage === 0.512 && pivot !== 0));
            const soumis = rendreVisible3d(camera, 800, 800, [rendu], () => {
              if (visible) {
                expect(surface.visible).toBe(true);
                if (surface instanceof THREE.InstancedMesh) expect(surface.count).toBe(1);
                else expect(surface.geometry.drawRange.count).toBe(36);
              }
            });
            if (visible) expect(soumis).toBe(1);
            else if (pivot === 0 && decalage === 0.545) expect(soumis).toBe(0);
            else expect(soumis).toBeLessThanOrEqual(1);
            expect(surface.visible).toBe(true);
            if (surface instanceof THREE.InstancedMesh) expect(surface.count).toBe(3);
            else expect(surface.geometry.drawRange.count).toBe(Infinity);
            rendu.vider();
          }
        }
      }
    }
  });

  it("garde le prisme quand les produits du shader Float32 arrondissent près d’une annulation", () => {
    const groupe = new THREE.Group();
    groupe.rotation.z = THREE.MathUtils.degToRad(10.03);
    const rendu = new SceneRendu(groupe, 1);
    const temoin = prisme(500_000, -1, "bord", false);
    rendu.mettreAJour([temoin, prisme(500_020, -1, "loin", false)], "rev");
    const surface = groupe.children[0] as THREE.Mesh;
    const camera = new THREE.OrthographicCamera(-0.51, 0.51, 0.51, -0.51, 0.1, 100);
    camera.position.set(492_357.84375, 87_081.49898686487, 10);
    expect(sommetsDansCanevas(camera, surface, temoin)).toBe(true);
    expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
      expect(surface.visible).toBe(true);
      expect(surface.geometry.drawRange.count).toBe(36);
    })).toBe(1);
    rendu.vider();
  });

  it("conserve le lot quand un uniforme Float32 sort du domaine normal", () => {
    const groupe = new THREE.Group();
    const rendu = new SceneRendu(groupe, 1);
    rendu.mettreAJour([prisme(20, 0, "loin", false)], "rev");
    const surface = groupe.children[0] as THREE.Mesh;
    const camera = cameraOrthographique();
    for (const position of [2 ** -127, 2 ** 128]) {
      groupe.position.x = position;
      expect(rendreVisible3d(camera, 800, 800, [rendu], () => {
        expect(surface.visible).toBe(true);
      })).toBe(1);
    }
    rendu.vider();
  });

  it("soumet une petite partie d'un lot de 20 000 instances réparties sur un alignement", () => {
    const groupe = new THREE.Group();
    const rendu = new SceneRendu(groupe, 1);
    rendu.mettreAJour(Array.from({ length: 20_000 }, (_, i) => entree(i * 10, String(i), true)), "rev");
    const surface = groupe.children[0] as THREE.InstancedMesh;
    expect(surface.count).toBe(20_000);
    expect(rendreVisible3d(cameraOrthographique(), 800, 800, [rendu], () => { expect(surface.count).toBe(1); })).toBe(1);
    expect(surface.count).toBe(20_000);
    rendu.vider();
  });
});
