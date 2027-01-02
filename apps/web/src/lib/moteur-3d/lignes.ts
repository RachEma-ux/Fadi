/**
 * Voies, cours d'eau et autres lignes de l'aperçu 3D (GEO-110) : un trait de largeur constante à l'écran. Le trait ne dit
 * rien de la largeur réelle, que la source ne donne pas. three.js seulement.
 */
import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";

export const LARGEUR_TRAIT_PX = 3;

interface Ligne { readonly positions: ArrayLike<number>; readonly segments: ArrayLike<number> }

/** Extrémités des segments, deux points à la suite, dans l'ordre des objets. */
export function extremites(lignes: readonly Ligne[]): Float32Array {
  const points = new Float32Array(lignes.reduce((n, l) => n + l.segments.length, 0) * 3);
  let suivant = 0;
  for (const { positions, segments } of lignes) for (let i = 0; i < segments.length; i++) {
    for (let axe = 0; axe < 3; axe++) points[suivant++] = positions[segments[i]! * 3 + axe]!;
  }
  return points;
}

/** Plan horizontal de chaque segment à niveau : sa profondeur est alors celle des surfaces du même niveau. Un segment en pente garde la sienne. */
export function plansDesSegments(points: Float32Array): Float32Array {
  const plans = new Float32Array(points.length / 6 * 4);
  for (let i = 0; i < plans.length / 4; i++) if (points[i * 6 + 2] === points[i * 6 + 5]) plans.set([0, 0, 1, points[i * 6 + 2]!], i * 4);
  return plans;
}

export function traits(lignes: readonly Ligne[], couleur: string, opacite: number, largeurPx = LARGEUR_TRAIT_PX): LineSegments2 {
  const points = extremites(lignes);
  const geometrie = new LineSegmentsGeometry().setPositions(points);
  geometrie.setAttribute("fadiPlanTriangle", new THREE.InstancedBufferAttribute(plansDesSegments(points), 4));
  return new LineSegments2(geometrie, new LineMaterial({
    color: couleur, linewidth: largeurPx, opacity: opacite, transparent: opacite < 1, depthWrite: opacite === 1,
  }));
}

export const estTrait = (objet: THREE.Object3D): objet is LineSegments2 => objet instanceof LineSegments2;

/**
 * Distance d'un trait sous le pointeur, comparable à celle des surfaces : un trait à niveau est touché à quelques pixels de
 * son axe, sa distance est donc prise sur son plan, là où passe le rayon.
 */
export function distanceAuTrait(rayon: THREE.Ray, trait: LineSegments2, segment: number, distance: number): number {
  const debut = trait.geometry.getAttribute("instanceStart"), fin = trait.geometry.getAttribute("instanceEnd");
  if (debut.getZ(segment) !== fin.getZ(segment) || Math.abs(rayon.direction.z) < 1e-6) return distance;
  const niveau = new THREE.Vector3(0, 0, debut.getZ(segment)).applyMatrix4(trait.matrixWorld).z;
  const t = (niveau - rayon.origin.z) / rayon.direction.z;
  return t >= 0 ? t : distance;
}
