/**
 * Caméras du lecteur 3D (ADR-MOTEUR3D-01, étape 5 ; voie A, lot A5b) : point de vue lu et rejoué, projection d'un point à
 * l'écran, cadre de la caméra parallèle. Le choix des vues (perspective, dessus, façades…) reste à l'hôte.
 *
 * Ni React ni module de l'application : three.js seulement.
 */
import * as THREE from "three";

export interface Point3 { x: number; y: number; z: number }
/** Point de vue enregistrable : position de la caméra et point visé, repère local en mètres. */
export interface PointDeVue { position: Point3; cible: Point3 }

const mm = (v: number) => Math.round(v * 1000) / 1000;

/** Point de vue courant, arrondi au millimètre (stable d'une lecture à l'autre). */
export function lirePointDeVue(camera: THREE.Camera, cible: THREE.Vector3): PointDeVue {
  const p = camera.position;
  return { position: { x: mm(p.x), y: mm(p.y), z: mm(p.z) }, cible: { x: mm(cible.x), y: mm(cible.y), z: mm(cible.z) } };
}

/** Rejoue un point de vue : place la caméra et le point visé (l'hôte met ensuite à jour ses contrôles). */
export function placerPointDeVue(camera: THREE.Camera, cible: THREE.Vector3, v: PointDeVue): void {
  camera.position.set(v.position.x, v.position.y, v.position.z);
  cible.set(v.cible.x, v.cible.y, v.cible.z);
}

/** Position à l'écran (px, relative au canevas) d'un point du modèle, ou null hors du volume de vue en profondeur. */
export function projeterSurEcran(p: Point3, camera: THREE.Camera, largeur: number, hauteur: number): { x: number; y: number } | null {
  const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
  if (v.z > 1 || v.z < -1) return null;
  return { x: ((v.x + 1) / 2) * largeur, y: ((1 - v.y) / 2) * hauteur };
}

/** Cadre de la caméra parallèle : demi-largeur `echelle`, hauteur selon le rapport du canevas. */
export function ajusterCameraParallele(camera: THREE.OrthographicCamera, echelle: number, largeur: number, hauteur: number): void {
  const a = largeur / hauteur;
  camera.left = -echelle;
  camera.right = echelle;
  camera.top = echelle / a;
  camera.bottom = -echelle / a;
  camera.updateProjectionMatrix();
}
