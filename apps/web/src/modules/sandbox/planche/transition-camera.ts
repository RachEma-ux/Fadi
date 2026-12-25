/**
 * Transition entre scènes (FAB-232, D8-F12-046) : la vue glisse de la caméra affichée à celle de la scène rappelée. Pur
 * calcul Three.js, sans React ni DOM. La caméra de travail est déjà celle de la scène (enregistrement, visée, captures) :
 * seule l'image montre le trajet.
 *
 * L'orientation tourne au plus court, la visée glisse, et la demi-hauteur de la vue comme son ouverture suivent une
 * progression géométrique : une scène parallèle (perspective très fermée, 1°) se rejoint sans saut de taille.
 */
import * as THREE from "three";

/** Durée du trajet (ms). */
export const DUREE_TRANSITION_MS = 700;

export interface PoseCamera {
  readonly position: THREE.Vector3;
  readonly cible: THREE.Vector3;
  readonly orientation: THREE.Quaternion;
  /** Champ de vision vertical (degrés). */
  readonly champ: number;
  readonly parallele: boolean;
  /** Part des verticales droites (0 à 1). */
  readonly verticales: number;
}

/** Départ et arrivée doux, vitesse nulle aux deux bouts ; `k` borné à [0, 1]. */
export function progressionTransition(k: number): number {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
}

const ouverture = (champ: number) => Math.tan((champ * Math.PI) / 360);
const geometrique = (a: number, b: number, k: number) => a * Math.pow(b / a, k);

export function memePose(a: PoseCamera, b: PoseCamera): boolean {
  return a.parallele === b.parallele && Math.abs(a.verticales - b.verticales) < 1e-6 && Math.abs(a.champ - b.champ) < 1e-6 && a.position.distanceTo(b.position) < 1e-6 && a.cible.distanceTo(b.cible) < 1e-6 && a.orientation.angleTo(b.orientation) < 1e-6;
}

/** Pose à la progression `k` (0 = départ, 1 = arrivée) ; aux deux bouts, les poses reçues telles quelles. */
export function poseIntermediaire(a: PoseCamera, b: PoseCamera, k: number): PoseCamera {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const da = Math.max(1e-6, a.position.distanceTo(a.cible));
  const db = Math.max(1e-6, b.position.distanceTo(b.cible));
  const o = geometrique(ouverture(a.champ), ouverture(b.champ), k);
  const distance = geometrique(da * ouverture(a.champ), db * ouverture(b.champ), k) / o;
  const orientation = a.orientation.clone().slerp(b.orientation, k);
  const cible = a.cible.clone().lerp(b.cible, k);
  return {
    position: new THREE.Vector3(0, 0, distance).applyQuaternion(orientation).add(cible),
    cible,
    orientation,
    champ: (Math.atan(o) * 360) / Math.PI,
    parallele: a.parallele && b.parallele,
    verticales: a.verticales + (b.verticales - a.verticales) * k,
  };
}
