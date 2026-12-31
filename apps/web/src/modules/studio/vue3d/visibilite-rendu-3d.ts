import * as THREE from "three";

type TableauRendu = Float32Array | Uint32Array;

/**
 * Conserve une copie de référence seulement pour les lots effectivement rognés. Le tampon en place
 * conserve son identité côté GPU : aucune nouvelle géométrie ni aucun nouvel attribut à chaque zoom.
 */
class PlagesRendu {
  private reference: TableauRendu | undefined;
  private longueur = 0;
  private readonly offsets: readonly number[];

  constructor(private readonly attribut: THREE.BufferAttribute, tailles: readonly number[]) {
    const offsets = [0];
    for (const taille of tailles) offsets.push(offsets[offsets.length - 1]! + taille);
    this.offsets = offsets;
  }

  compacter(visibles: readonly number[]): number {
    const tableau = this.attribut.array as TableauRendu;
    const reference = this.reference ??= tableau.slice();
    let curseur = 0;
    // Les plages restent dans l'ordre d'origine, y compris pour les matériaux transparents.
    for (let i = 0; i < visibles.length; i++) {
      const debut = this.offsets[visibles[i]!]!;
      while (i + 1 < visibles.length && visibles[i + 1] === visibles[i]! + 1) i++;
      const fin = this.offsets[visibles[i]! + 1]!;
      if (debut !== curseur) {
        tableau.set(reference.subarray(debut, fin), curseur);
        this.longueur = curseur + fin - debut;
      }
      curseur += fin - debut;
    }
    this.signaler();
    return curseur;
  }

  restaurer(): void {
    if (!this.longueur) return;
    const tableau = this.attribut.array as TableauRendu;
    tableau.set(this.reference!.subarray(0, this.longueur));
    // Le prochain plein rendu doit aussi récupérer la référence côté GPU.
    this.signaler();
    this.longueur = 0;
  }

  private signaler(): void {
    if (!this.longueur) return;
    // Les écritures forment toujours un préfixe. Garder le plus long préfixe encore en attente.
    const enAttente = this.attribut.updateRanges[0]?.count ?? 0;
    this.attribut.clearUpdateRanges();
    this.attribut.addUpdateRange(0, Math.max(this.longueur, enAttente));
    this.attribut.needsUpdate = true;
  }
}

/** Bornes de la géométrie effectivement envoyée au GPU. Une borne incertaine reste toujours candidate. */
export function bornesRendu(positions: Float32Array): THREE.Box3 | null {
  if (!positions.length) return null;
  const boite = new THREE.Box3();
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    point.fromArray(positions, i);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) return null;
    boite.expandByPoint(point);
  }
  return boite;
}

export interface ProjectionVisible {
  vue: THREE.Matrix4;
  projection: THREE.Matrix4;
  margeX: number;
  margeY: number;
}

type FiltreLateral = (borne: THREE.Box3) => boolean;

const MIN_NORMAL_FLOAT32 = 2 ** -126;

// Les uniformes WebGL sont téléversés en Float32. En cas de dépassement ou de dénormalisation,
// garder la géométrie : le calcul CPU ne peut pas garantir de quel côté tombe le sommet.
function arrondirUniforme(matrice: THREE.Matrix4): boolean {
  const elements = matrice.elements;
  for (let i = 0; i < elements.length; i++) {
    const valeur = Math.fround(elements[i]!);
    if (!Number.isFinite(valeur) || (valeur !== 0 && Math.abs(valeur) < MIN_NORMAL_FLOAT32)) return false;
    elements[i] = valeur;
  }
  return true;
}

function normeLignes(matrice: THREE.Matrix4): number {
  const e = matrice.elements;
  return Math.max(...[0, 1, 2, 3].map((i) => Math.abs(e[i]!) + Math.abs(e[i + 4]!) + Math.abs(e[i + 8]!) + Math.abs(e[i + 12]!)));
}

/** Construit les quatre plans latéraux avec la précision des deux uniformes utilisés par WebGL. */
export function filtreLateral(cadrage: ProjectionVisible, modele: THREE.Matrix4): FiltreLateral | null {
  // Three compose view * model avant la conversion Float32. Le shader applique ensuite P à MV * position.
  const modeleVue = new THREE.Matrix4().multiplyMatrices(cadrage.vue, modele);
  if (!arrondirUniforme(modeleVue)) return null;
  const projection = cadrage.projection;
  const clip = new THREE.Matrix4().multiplyMatrices(projection, modeleVue).elements;
  const projectionAbsolue = new THREE.Matrix4().fromArray(projection.elements.map(Math.abs));
  const modeleVueAbsolu = new THREE.Matrix4().fromArray(modeleVue.elements.map(Math.abs));
  const absolus = new THREE.Matrix4().multiplyMatrices(projectionAbsolue, modeleVueAbsolu).elements;

  const normeP = normeLignes(projectionAbsolue);
  const normeMV = normeLignes(modeleVueAbsolu);
  const maximum = 2 ** 126 / Math.max(1, normeMV, normeP, normeP * normeMV);
  const sousFlux = 2 ** -120 * (1 + normeP * (1 + normeMV));

  function plan(ligne: number, signe: number, marge: number) {
    const normale = new THREE.Vector3();
    const erreur = new THREE.Vector3();
    for (let axe = 0; axe < 3; axe++) {
      const colonne = axe * 4;
      normale.setComponent(axe, clip[colonne + 3]! + signe * marge * clip[colonne + ligne]!);
      erreur.setComponent(axe, absolus[colonne + 3]! + marge * absolus[colonne + ligne]!);
    }
    return {
      normale,
      constante: clip[15]! + signe * marge * clip[12 + ligne]!,
      erreur,
      erreurConstante: absolus[15]! + marge * absolus[12 + ligne]!,
    };
  }
  // w ± marge*x/y : ni division par w ni test CPU des plans proche et lointain.
  const plans = [plan(0, 1, cadrage.margeX), plan(0, -1, cadrage.margeX), plan(1, 1, cadrage.margeY), plan(1, -1, cadrage.margeY)];

  return ({ min, max }) => {
    const x = Math.max(Math.abs(min.x), Math.abs(max.x));
    const y = Math.max(Math.abs(min.y), Math.abs(max.y));
    const z = Math.max(Math.abs(min.z), Math.abs(max.z));
    if (!(Math.max(x, y, z, 1) <= maximum)) return true;
    for (const { normale: n, constante, erreur: e, erreurConstante } of plans) {
      const extremum = constante + n.x * (n.x >= 0 ? max.x : min.x)
        + n.y * (n.y >= 0 ? max.y : min.y) + n.z * (n.z >= 0 ? max.z : min.z);
      // |P| * |MV| borne les termes avant annulation. 2^-18 couvre les arrondis de
      // deux produits matrice-vecteur Float32 (quatre produits et trois sommes par ligne).
      const marge = 2 ** -18 * (erreurConstante + e.x * x + e.y * y + e.z * z) + 2 * sousFlux;
      if (extremum < -marge) return false;
    }
    return true;
  };
}

/** Réserve un pixel de chaque côté du canevas pour les traits et l’arrondi du cadrage. */
function projectionVisible(camera: THREE.Camera, largeur: number, hauteur: number): ProjectionVisible | null {
  if (!(largeur > 0 && hauteur > 0 && Number.isFinite(largeur) && Number.isFinite(hauteur))) return null;
  if (camera.coordinateSystem !== THREE.WebGLCoordinateSystem) return null;
  camera.updateWorldMatrix(true, false);
  const projection = camera.projectionMatrix.clone();
  if (!arrondirUniforme(projection)) return null;
  return { vue: camera.matrixWorldInverse, projection, margeX: largeur / (largeur + 2), margeY: hauteur / (hauteur + 2) };
}

/** Le raccord avec le moteur ne laisse le filtrage actif que pendant le rendu d'une trame à l'écran. */
export interface GroupeVisibilite3d {
  restreindre: (projection: ProjectionVisible) => number;
  retablir: () => void;
}

export function rendreVisible3d(
  camera: THREE.Camera, largeur: number, hauteur: number, groupes: readonly GroupeVisibilite3d[], rendre: () => void,
): number | null {
  const projection = projectionVisible(camera, largeur, hauteur);
  let soumises: number | null = null;
  try {
    if (projection) soumises = groupes.reduce((n, g) => n + g.restreindre(projection), 0);
    rendre();
    return soumises;
  } finally {
    if (projection) for (const groupe of groupes) groupe.retablir();
  }
}

/** Retient les bornes et les tailles des plages lors de la construction d'un lot. */
export class VisibiliteLot {
  private readonly surfacePlages: PlagesRendu;
  private lignesPlages: PlagesRendu | undefined;
  private readonly visibles: number[] = [];
  private actif = false;
  private surfaceVisible = true;
  private lignesVisibles = true;
  private compte = 0;

  constructor(
    private readonly surface: THREE.Mesh,
    private readonly lignes: THREE.LineSegments | null,
    private readonly bornes: readonly (THREE.Box3 | null)[],
    indices: readonly number[],
    private readonly sommetsLignes: readonly number[],
  ) {
    const instances = surface instanceof THREE.InstancedMesh;
    this.surfacePlages = new PlagesRendu(instances ? surface.instanceMatrix : surface.geometry.index!, indices);
  }

  restreindre(filtre: FiltreLateral | null): number {
    if (!filtre) return this.bornes.length;
    const visibles = this.visibles;
    visibles.length = 0;
    for (let i = 0; i < this.bornes.length; i++) {
      const borne = this.bornes[i];
      if (!borne || filtre(borne)) visibles.push(i);
    }
    if (visibles.length === this.bornes.length) return visibles.length;
    this.actif = true;
    this.surfaceVisible = this.surface.visible;
    this.lignesVisibles = this.lignes?.visible ?? false;
    if (this.surface instanceof THREE.InstancedMesh) this.compte = this.surface.count;
    if (!visibles.length) {
      this.surface.visible = false;
      if (this.lignes) this.lignes.visible = false;
      return 0;
    }
    const taille = this.surfacePlages.compacter(visibles);
    if (this.surface instanceof THREE.InstancedMesh) this.surface.count = visibles.length;
    else this.surface.geometry.setDrawRange(0, taille);
    if (this.lignes) {
      const geometrie = this.lignes.geometry;
      if (!this.lignesPlages) {
        // Un index identité dessine les mêmes segments dans le même ordre en pleine scène.
        const n = geometrie.attributes.position!.count;
        const index = new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1);
        index.setUsage(THREE.DynamicDrawUsage);
        geometrie.setIndex(index);
        this.lignesPlages = new PlagesRendu(index, this.sommetsLignes);
      }
      geometrie.setDrawRange(0, this.lignesPlages.compacter(visibles));
    }
    return visibles.length;
  }

  retablir(): void {
    if (!this.actif) return;
    this.actif = false;
    this.surface.visible = this.surfaceVisible;
    this.surfacePlages.restaurer();
    if (this.surface instanceof THREE.InstancedMesh) this.surface.count = this.compte;
    else this.surface.geometry.setDrawRange(0, Infinity);
    if (this.lignes) {
      this.lignes.visible = this.lignesVisibles;
      this.lignesPlages?.restaurer();
      this.lignes.geometry.setDrawRange(0, Infinity);
    }
  }
}
