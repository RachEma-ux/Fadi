import * as THREE from "three";
import { libererObjet } from "./ressources-gpu";
import type { TuileTerrainMaillee } from "./terrain-multiechelle";

type MaillageRelief = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

function maillageRelief(tuiles: readonly TuileTerrainMaillee[], plans?: THREE.Plane[]): MaillageRelief | null {
  const dessinees = tuiles.filter((tuile) => tuile.indices.length > 0);
  const premiere = dessinees[0];
  if (!premiere) return null;

  // Une même translation en double précision pour toutes les tuiles : un bord partagé garde les mêmes
  // coordonnées Float32 de part et d'autre. Le Mesh remet l'ancre dans le repère métrique du projet.
  const ancre = new THREE.Vector3(premiere.positions[0]!, premiere.positions[1]!, premiere.positions[2]!);
  const positions = new Float32Array(dessinees.reduce((total, tuile) => total + tuile.positions.length, 0));
  const indices = new Uint32Array(dessinees.reduce((total, tuile) => total + tuile.indices.length, 0));
  let iPosition = 0;
  let iIndice = 0;
  for (const tuile of dessinees) {
    const premierSommet = iPosition / 3;
    for (let i = 0; i < tuile.positions.length; i += 3) {
      positions[iPosition++] = tuile.positions[i]! - ancre.x;
      positions[iPosition++] = tuile.positions[i + 1]! - ancre.y;
      positions[iPosition++] = tuile.positions[i + 2]! - ancre.z;
    }
    for (const indice of tuile.indices) indices[iIndice++] = premierSommet + indice;
  }

  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometrie.setIndex(new THREE.BufferAttribute(indices, 1));
  geometrie.computeVertexNormals();
  const materiau = new THREE.MeshStandardMaterial({
    color: "#9aa5b1", flatShading: true, side: THREE.DoubleSide,
    ...(plans ? { clippingPlanes: plans } : {}),
  });
  const mesh = new THREE.Mesh(geometrie, materiau);
  mesh.position.copy(ancre);
  mesh.receiveShadow = true;
  return mesh;
}

/** Relief de lecture seule. Un Mesh par scène, avec des ressources qui lui appartiennent. */
export class CalqueRelief {
  private tuiles: readonly TuileTerrainMaillee[] | null = null;
  private mesh: MaillageRelief | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly plans?: THREE.Plane[]) {}

  poser(tuiles: readonly TuileTerrainMaillee[] | null): boolean {
    if (tuiles === this.tuiles) return false;
    const suivant = tuiles ? maillageRelief(tuiles, this.plans) : null;
    this.liberer();
    this.tuiles = tuiles;
    this.mesh = suivant;
    if (suivant) this.scene.add(suivant);
    return true;
  }

  liberer(): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      libererObjet(this.mesh);
    }
    this.mesh = null;
    this.tuiles = null;
  }
}
