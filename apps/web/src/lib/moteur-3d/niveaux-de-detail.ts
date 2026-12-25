/**
 * Scènes volumineuses (PLA-302), couche commune des vues 3D : ce qui se dessine ensemble, et ce qui n'a pas à l'être.
 *
 * - `reunirTraits` : des traits de même style, dessinés un par un, deviennent un seul objet. Mêmes sommets, mêmes
 *   longueurs cumulées des tirets : le dessin ne change pas.
 * - `regrouperObjets` : les objets opaques de même matière deviennent un seul maillage par lot. Chaque lot garde la table
 *   « triangle vers objet » (`picking.ts`) : un rayon désigne toujours l'objet d'origine.
 *
 * Rien ici ne lit ni ne change le modèle : accrochage, cotes, coupes et exports gardent la géométrie exacte. Les tableaux
 * restent en mémoire vive : si la carte graphique perd son contexte, three.js renvoie les tampons.
 *
 * Ni React ni module de l'application : three.js seulement.
 */
import * as THREE from "three";
import { tablePicking, type TablePicking } from "./picking";

// ————————————————————————————————————————————————————————————— Traits

/** Un trait simple, posé sans transformation, dont l'hôte n'a pas à suivre l'objet. */
const estTraitSimple = (o: THREE.Object3D): o is THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial> => {
  const l = o as THREE.Line & { isLineSegments?: boolean; isLineLoop?: boolean };
  return l.isLine === true && !l.isLineSegments && !l.isLineLoop && !Array.isArray(l.material) && l.children.length === 0 && !l.geometry.index
    && l.position.lengthSq() === 0 && l.scale.x === 1 && l.scale.y === 1 && l.scale.z === 1 && l.quaternion.w === 1;
};

function cleTrait(l: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>): string {
  const m = l.material, d = m as THREE.LineBasicMaterial & { dashSize?: number; gapSize?: number };
  return [m.type, m.color.getHex(), m.opacity, m.transparent, m.depthTest, m.depthWrite, m.linewidth, d.dashSize ?? "", d.gapSize ?? "", l.renderOrder, l.frustumCulled, l.visible, JSON.stringify(l.userData)].join("|");
}

/**
 * Réunit sur place les traits simples d'un groupe, par style et par données d'hôte (`userData`). `garder` : traits que
 * l'hôte montre ou cache un par un ; ils restent seuls.
 */
export function reunirTraits(groupe: THREE.Object3D, garder: ReadonlySet<THREE.Object3D> = new Set()): void {
  const lots = new Map<string, THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[]>();
  for (const o of groupe.children) {
    if (garder.has(o) || !estTraitSimple(o)) continue;
    const cle = cleTrait(o), lot = lots.get(cle);
    if (lot) lot.push(o);
    else lots.set(cle, [o]);
  }
  const retires = new Set<THREE.Object3D>(), poses = new Map<THREE.Object3D, THREE.Object3D>();
  for (const lot of lots.values()) {
    if (lot.length < 2) continue;
    const segments = lot.reduce((n, l) => n + Math.max(0, l.geometry.getAttribute("position").count - 1), 0);
    const positions = new Float32Array(segments * 6), tirets = lot[0]!.geometry.getAttribute("lineDistance") ? new Float32Array(segments * 2) : null;
    let i = 0;
    for (const l of lot) {
      const p = l.geometry.getAttribute("position"), d = l.geometry.getAttribute("lineDistance");
      for (let k = 0; k + 1 < p.count; k++, i++) {
        positions.set([p.getX(k), p.getY(k), p.getZ(k), p.getX(k + 1), p.getY(k + 1), p.getZ(k + 1)], i * 6);
        tirets?.set([d.getX(k), d.getX(k + 1)], i * 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    if (tirets) g.setAttribute("lineDistance", new THREE.BufferAttribute(tirets, 1));
    const premier = lot[0]!, reuni = new THREE.LineSegments(g, premier.material);
    reuni.renderOrder = premier.renderOrder;
    reuni.frustumCulled = premier.frustumCulled;
    reuni.visible = premier.visible;
    reuni.userData = premier.userData;
    poses.set(premier, reuni);
    for (const l of lot) {
      retires.add(l);
      l.geometry.dispose();
      if (l !== premier) l.material.dispose();
    }
  }
  if (!retires.size) return;
  const suite = groupe.children.flatMap((o) => poses.get(o) ?? (retires.has(o) ? [] : [o]));
  groupe.remove(...retires);
  groupe.children.length = 0;
  groupe.add(...suite);
}

// ————————————————————————————————————————————————————————————— Objets

/** Objet d'origine d'un lot, tel que l'hôte le connaît. */
export interface ObjetRegroupe {
  readonly nom: string;
  readonly donnees: Record<string, unknown>;
}

interface DonneesLotObjets {
  readonly table: TablePicking;
  readonly objets: ReadonlyMap<string, ObjetRegroupe>;
}

const CLE_LOT = "lotObjets";
const ATTRIBUTS: Readonly<Record<string, number>> = { position: 3, normal: 3, uv: 2, uv1: 2 };

/** Maillage simple et opaque : le seul qui se regroupe. Un objet transparent garde sa place dans l'ordre de dessin. */
function regroupable(o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
  if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || m.material.transparent || m.children.length > 0 || !m.visible) return false;
  const g = m.geometry, noms = Object.keys(g.attributes);
  return noms.includes("position") && noms.every((n) => ATTRIBUTS[n] === g.getAttribute(n).itemSize) && Object.keys(g.morphAttributes).length === 0
    && g.groups.length === 0 && g.drawRange.start === 0 && g.drawRange.count === Infinity;
}

/**
 * Regroupe sur place les objets opaques de la racine par matière. À appeler une fois les matrices monde à jour et avant le
 * premier rendu. Les objets non regroupables et les nœuds sans maillage (étiquettes, caméras) ne bougent pas.
 */
export function regrouperObjets(racine: THREE.Object3D): void {
  const lots = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
  racine.traverse((o) => {
    if (!regroupable(o)) return;
    const cle = `${o.material.uuid}|${Object.keys(o.geometry.attributes).sort().join()}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`, lot = lots.get(cle);
    if (lot) lot.push(o);
    else lots.set(cle, [o]);
  });
  const versRacine = racine.matrixWorld.clone().invert();
  for (const lot of lots.values()) if (lot.length > 1) racine.add(fusionner(lot, versRacine));
  racine.updateMatrixWorld(true);
}

function fusionner(lot: readonly THREE.Mesh<THREE.BufferGeometry, THREE.Material>[], versRacine: THREE.Matrix4): THREE.Mesh {
  const premier = lot[0]!, noms = Object.keys(premier.geometry.attributes);
  const sommets = lot.reduce((n, m) => n + m.geometry.getAttribute("position").count, 0);
  const taille = (m: THREE.Mesh) => m.geometry.index?.count ?? m.geometry.getAttribute("position").count;
  const indices = new Uint32Array(lot.reduce((n, m) => n + taille(m), 0));
  const tableaux = new Map(noms.map((n) => [n, new Float32Array(sommets * ATTRIBUTS[n]!)]));
  const objets = new Map<string, ObjetRegroupe>(), membres: { id: string; triangles: number }[] = [];
  const place = new THREE.Matrix4(), normale = new THREE.Matrix3(), v = new THREE.Vector3();
  let s = 0, i = 0;
  for (const m of lot) {
    const g = m.geometry, n = g.getAttribute("position").count, total = taille(m);
    place.multiplyMatrices(versRacine, m.matrixWorld);
    normale.getNormalMatrix(place);
    for (const [nom, sortie] of tableaux) {
      const a = g.getAttribute(nom);
      for (let k = 0; k < n; k++) {
        if (nom === "position" || nom === "normal") {
          v.fromBufferAttribute(a, k);
          if (nom === "position") v.applyMatrix4(place);
          else v.applyMatrix3(normale).normalize();
          v.toArray(sortie, (s + k) * 3);
        } else {
          sortie[(s + k) * 2] = a.getX(k);
          sortie[(s + k) * 2 + 1] = a.getY(k);
        }
      }
    }
    // Un objet en miroir : le sens de ses triangles s'inverse, son endroit reste son endroit.
    const miroir = place.determinant() < 0;
    for (let k = 0; k < total; k++) {
      const rang = miroir && k % 3 ? k + (k % 3 === 1 ? 1 : -1) : k;
      indices[i + k] = s + (g.index ? g.index.getX(rang) : rang);
    }
    const id = m.uuid;
    membres.push({ id, triangles: total / 3 });
    objets.set(id, { nom: m.name, donnees: m.userData });
    s += n;
    i += total;
    m.removeFromParent();
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  for (const [nom, t] of tableaux) g.setAttribute(nom, new THREE.BufferAttribute(t, ATTRIBUTS[nom]!));
  g.setIndex(new THREE.BufferAttribute(sommets > 65535 ? indices : new Uint16Array(indices), 1));
  const r = new THREE.Mesh(g, premier.material);
  r.castShadow = premier.castShadow;
  r.receiveShadow = premier.receiveShadow;
  r.renderOrder = premier.renderOrder;
  r.userData[CLE_LOT] = { table: tablePicking("", membres), objets } satisfies DonneesLotObjets;
  return r;
}

/** Objet d'origine touché par un rayon : le membre du lot, ou l'objet lui-même s'il n'est pas regroupé. */
export function objetTouche(impact: Pick<THREE.Intersection, "object" | "faceIndex">): ObjetRegroupe | null {
  const lot = impact.object.userData[CLE_LOT] as DonneesLotObjets | undefined;
  if (!lot) return { nom: impact.object.name, donnees: impact.object.userData };
  const id = typeof impact.faceIndex === "number" ? lot.table.resoudre(impact.faceIndex) : null;
  return id === null ? null : lot.objets.get(id) ?? null;
}
