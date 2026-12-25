/**
 * Détail selon la distance (PLA-302), couche commune des vues 3D : un maillage dense et lointain se dessine avec moins de
 * triangles, à moins d'un pixel de sa forme exacte.
 *
 * L'écart de chaque version, en mètres, est rapporté aux pixels de la vue, au
 * point du maillage le plus proche de la caméra. Deux seuils (alléger, revenir) évitent qu'une version hésite. Une forme
 * que rien n'allège (boîtes, murs) garde sa version exacte, comme un maillage texturé ou à carte de lumière.
 *
 * Un rayon touche toujours la forme exacte. Le simplificateur ne se charge que si la scène est dense.
 */
import * as THREE from "three";

/** En dessous, la scène se dessine en entier : l'alléger ne se verrait pas. */
const TRIANGLES_SCENE = 20_000;
const TRIANGLES_MAILLAGE = 512;
/** Écarts essayés, en mètres. */
const ECARTS = [0.002, 0.008, 0.03, 0.12] as const;
/** Une version ne se garde que si elle retire assez de triangles à la précédente. */
const PART_GARDEE = 0.6;
/** Le simplificateur rend un écart moyen ; la forme s'en éloigne par endroits du double (mesuré par l'essai). */
const MARGE = 2;
/** Pixels : alléger sous le premier, revenir au-dessus du second. */
export const SEUIL_ALLEGER = 0.7;
export const SEUIL_REVENIR = 1;

type Simplifier = (indices: Uint32Array, positions: Float32Array, pas: number, cible: number, ecart: number, options: ["ErrorAbsolute"]) => [Uint32Array, number];

/** Version d'une forme : `ecart` en mètres dans le repère du maillage, 0 pour la forme exacte. */
export interface Version {
  readonly geometrie: THREE.BufferGeometry;
  readonly ecart: number;
}

const trianglesDe = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute("position").count) / 3;

/** Un maillage opaque et dense, sans image posée dessus. */
function allegeable(o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
  if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || m.material.transparent) return false;
  const g = m.geometry, noms = Object.keys(g.attributes);
  return noms.length === 2 && noms.includes("position") && noms.includes("normal") && Object.keys(g.morphAttributes).length === 0
    && g.groups.length === 0 && g.drawRange.start === 0 && g.drawRange.count === Infinity && trianglesDe(g) >= TRIANGLES_MAILLAGE;
}

/**
 * Versions d'une forme, de l'exacte à la plus légère. Les sommets de même place sont réunis avant de simplifier ; chaque
 * coin reprend, parmi les normales d'origine à cette place, la plus proche de celle du triangle.
 */
export function versionsDe(exacte: THREE.BufferGeometry, simplifier: Simplifier): Version[] {
  const p = exacte.getAttribute("position"), n = exacte.getAttribute("normal"), places = new Map<string, number>();
  const reunis = new Uint32Array(p.count), positions: number[] = [], normales: number[][] = [];
  for (let i = 0; i < p.count; i++) {
    const cle = `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`;
    let k = places.get(cle);
    if (k === undefined) {
      places.set(cle, (k = normales.length));
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normales.push([]);
    }
    reunis[i] = k;
    normales[k]!.push(n.getX(i), n.getY(i), n.getZ(i));
  }
  const indices = Uint32Array.from({ length: trianglesDe(exacte) * 3 }, (_, i) => reunis[exacte.index ? exacte.index.getX(i) : i]!);
  const sommets = new Float32Array(positions), versions: Version[] = [{ geometrie: exacte, ecart: 0 }];
  let derniers = trianglesDe(exacte);
  for (const ecart of ECARTS) {
    const [simples, reel] = simplifier(indices, sommets, 3, 0, ecart, ["ErrorAbsolute"]);
    if (!simples.length || simples.length / 3 > derniers * PART_GARDEE) continue;
    derniers = simples.length / 3;
    const g = geometrieSimple(simples, sommets, normales);
    g.boundingSphere = exacte.boundingSphere;
    g.boundingBox = exacte.boundingBox;
    versions.push({ geometrie: g, ecart: reel * MARGE });
  }
  return versions;
}

function geometrieSimple(indices: Uint32Array, sommets: Float32Array, normales: readonly number[][]): THREE.BufferGeometry {
  const pos = new Float32Array(indices.length * 3), nor = new Float32Array(indices.length * 3);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < indices.length; t += 3) {
    [a, b, c].forEach((v, k) => v.fromArray(sommets, indices[t + k]! * 3).toArray(pos, (t + k) * 3));
    const face = b.sub(a).cross(c.sub(a));
    for (let k = 0; k < 3; k++) {
      const l = normales[indices[t + k]!]!;
      let mieux = 0, score = -Infinity;
      for (let i = 0; i < l.length; i += 3) {
        const s = face.x * l[i]! + face.y * l[i + 1]! + face.z * l[i + 2]!;
        if (s > score) [mieux, score] = [i, s];
      }
      nor.set([l[mieux]!, l[mieux + 1]!, l[mieux + 2]!], (t + k) * 3);
    }
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3)).setAttribute("normal", new THREE.BufferAttribute(nor, 3));
}

/** Rang de la version à dessiner, pour `pixels` par mètre au point le plus proche ; `courante` garde la main entre les seuils. */
export function rangVersion(ecarts: readonly number[], pixels: number, courante: number): number {
  let voulue = 0;
  ecarts.forEach((e, i) => {
    if (e * pixels <= SEUIL_ALLEGER) voulue = i;
  });
  return voulue > courante || (ecarts[courante] ?? 0) * pixels > SEUIL_REVENIR ? voulue : courante;
}

interface Suivi {
  readonly maillage: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  readonly exacte: THREE.BufferGeometry;
  /** Sphère de la forme, dans son repère : le maillage peut se déplacer. */
  readonly sphere: THREE.Sphere;
  courante: number;
}

export interface Allegement {
  /** Avant une image : choisit la version de chaque maillage pour cette caméra et cette hauteur d'image (pixels réels). */
  ajuster(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, hauteur: number): void;
  /** Triangles retirés à la scène par les versions en cours. */
  retires(): number;
  liberer(): void;
}

/** Suit les maillages denses d'une scène, matrices monde à jour ; `null` si elle n'est pas dense. */
export async function suivreAllegement(racine: THREE.Object3D): Promise<Allegement | null> {
  const denses: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
  racine.traverse((o) => {
    if (allegeable(o)) denses.push(o);
  });
  if (denses.reduce((n, m) => n + trianglesDe(m.geometry), 0) < TRIANGLES_SCENE) return null;
  const { MeshoptSimplifier } = await import("meshoptimizer/simplifier");
  if (!MeshoptSimplifier.supported) return null;
  await MeshoptSimplifier.ready;
  const simplifier = MeshoptSimplifier.simplify as Simplifier, versions = new Map<THREE.BufferGeometry, Version[]>();
  const suivis = denses.map((maillage): Suivi => {
    const exacte = maillage.geometry;
    if (!exacte.boundingSphere) exacte.computeBoundingSphere();
    maillage.raycast = function (lanceur, impacts) {
      const dessinee = this.geometry;
      this.geometry = exacte;
      THREE.Mesh.prototype.raycast.call(this, lanceur, impacts);
      this.geometry = dessinee;
    };
    return { maillage, exacte, sphere: exacte.boundingSphere!.clone(), courante: 0 };
  });
  const oeil = new THREE.Vector3(), place = new THREE.Sphere();
  return {
    ajuster(camera, hauteur) {
      camera.updateMatrixWorld();
      oeil.setFromMatrixPosition(camera.matrixWorld);
      const base = (Math.abs(camera.projectionMatrix.elements[5]!) * hauteur) / 2;
      // Une forme préparée par image : la première approche d'une grande scène ne saccade pas.
      let prepare = false;
      for (const s of suivis) {
        place.copy(s.sphere).applyMatrix4(s.maillage.matrixWorld);
        const distance = camera instanceof THREE.OrthographicCamera ? 1 : Math.max(camera.near, oeil.distanceTo(place.center) - place.radius);
        const pixels = (base / distance) * s.maillage.matrixWorld.getMaxScaleOnAxis();
        let v = versions.get(s.exacte);
        if (!v) {
          if (prepare || ECARTS[0] * pixels > SEUIL_ALLEGER) continue;
          versions.set(s.exacte, (v = versionsDe(s.exacte, simplifier)));
          prepare = true;
        }
        const rang = rangVersion(v.map((x) => x.ecart), pixels, s.courante);
        if (rang === s.courante) continue;
        s.courante = rang;
        s.maillage.geometry = v[rang]!.geometrie;
      }
    },
    retires: () => suivis.reduce((n, s) => n + trianglesDe(s.exacte) - trianglesDe(s.maillage.geometry), 0),
    liberer() {
      for (const s of suivis) s.maillage.geometry = s.exacte;
      for (const v of versions.values()) for (const x of v) x.geometrie.dispose();
      versions.clear();
    },
  };
}
