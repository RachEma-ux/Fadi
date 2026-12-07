/**
 * Lots groupés du lecteur 3D (ADR-MOTEUR3D-01, étape 5 ; voie A, lot A5a) : les maillages génériques d'un même lot
 * (même clé, choisie par l'hôte : niveau, matière, classe…) sont copiés dans un seul tampon, pour peu d'appels de dessin
 * (banc synthétique du lot 0, scène équivalente P.118 : 1 199 → 24 ; P.118 complet de la recette `atelier-nouveau` :
 * 308 appels, arêtes comprises). La table « premier triangle → objet » de chaque lot sert à la désignation (`picking.ts`).
 *
 * Ni React ni module de l'application : three.js seulement. Les maillages sont génériques (identifiant, positions,
 * triangles, couleur, opacité) ; la géométrie reste calculée par les paquets.
 */
import * as THREE from "three";

/** Maillage générique reçu par le noyau : sommets x, y, z à la suite ; triangles en indices de sommets. */
export interface MaillageGenerique {
  objetId: string;
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  couleur: string;
  opacite: number;
}

/** Contenu d'un lot : tampons fusionnés et table des objets. */
export interface DonneesLot<M extends MaillageGenerique = MaillageGenerique> {
  cle: string;
  /** Maillages du lot, dans l'ordre d'arrivée. */
  maillages: M[];
  positions: Float32Array;
  /** Indices 16 bits jusqu'à 65 535 sommets, 32 bits au-delà. */
  indices: Uint16Array | Uint32Array;
  /** Premier triangle de chaque objet (croissant) et son identifiant. */
  debuts: number[];
  ids: string[];
}

/**
 * Regroupe les maillages par clé, dans l'ordre de première apparition des clés, et fusionne les tampons de chaque lot.
 */
export function regrouperEnLots<M extends MaillageGenerique>(maillages: Iterable<M>, cle: (m: M) => string): DonneesLot<M>[] {
  const parLot = new Map<string, M[]>();
  for (const m of maillages) {
    const k = cle(m);
    const l = parLot.get(k);
    if (l) l.push(m); else parLot.set(k, [m]);
  }
  const lots: DonneesLot<M>[] = [];
  for (const [k, liste] of parLot) lots.push(fusionner(k, liste));
  return lots;
}

function fusionner<M extends MaillageGenerique>(cle: string, liste: M[]): DonneesLot<M> {
  let nbSommets = 0;
  let nbIndices = 0;
  for (const m of liste) {
    nbSommets += m.positions.length / 3;
    nbIndices += m.indices.length;
  }
  const positions = new Float32Array(nbSommets * 3);
  const indices = nbSommets > 65535 ? new Uint32Array(nbIndices) : new Uint16Array(nbIndices);
  const debuts: number[] = [];
  const ids: string[] = [];
  let s = 0;
  let i = 0;
  for (const m of liste) {
    debuts.push(i / 3);
    ids.push(m.objetId);
    positions.set(m.positions, s * 3);
    for (let k = 0; k < m.indices.length; k++) indices[i + k] = m.indices[k]! + s;
    s += m.positions.length / 3;
    i += m.indices.length;
  }
  return { cle, maillages: liste, positions, indices, debuts, ids };
}

/** Géométrie three.js d'un lot, sphère et boîte englobantes calculées. */
export function geometrieDuLot(lot: DonneesLot): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(lot.positions, 3));
  geo.setIndex(new THREE.BufferAttribute(lot.indices, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}
