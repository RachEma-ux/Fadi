/**
 * Scènes volumineuses (PLA-302), couche commune des vues 3D : ce qui se dessine ensemble, et ce qui n'a pas à l'être.
 *
 * - `reunirTraits` : des traits de même style, dessinés un par un, deviennent un seul objet. Mêmes sommets, mêmes
 *   longueurs cumulées des tirets : le dessin ne change pas.
 * - `regrouperObjets` : les objets opaques de même matière deviennent un seul maillage par lot. Chaque lot garde la table
 *   « triangle vers objet » (`picking.ts`) : un rayon désigne toujours l'objet d'origine.
 * - `decouperEnZones` : un grand maillage se dessine par zones ; une zone hors de l'image n'est pas dessinée. L'ordre de dessin reste celui du maillage entier (`ordonnerZones`).
 * - `libererZonesLointaines` : au-delà d'un budget, les zones qui ne servent plus quittent la carte graphique.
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

/** Une forme répétée et lourde garde son tampon unique : un dessin par exemplaire coûte moins que ses copies. */
const SOMMETS_REPETES_MAX = 2048;
/** Mémoire que les lots d'une scène peuvent prendre ; au-delà, les objets restants se dessinent un par un. */
const OCTETS_LOTS_MAX = 96e6;

/**
 * Regroupe sur place les objets opaques de la racine par matière. À appeler une fois les matrices monde à jour et avant le
 * premier rendu. Les objets non regroupables et les nœuds sans maillage (étiquettes, caméras) ne bougent pas.
 * `mobile` : nœud que l'hôte déplacera ou cachera. Ses objets se regroupent entre eux et restent sous lui.
 */
export function regrouperObjets(racine: THREE.Object3D, mobile: (o: THREE.Object3D) => boolean = () => false): void {
  const porteur = (o: THREE.Object3D): THREE.Object3D => (o === racine || !o.parent || mobile(o) ? o : porteur(o.parent));
  const lots = new Map<string, { readonly sous: THREE.Object3D; readonly objets: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] }>(), usages = new Map<THREE.BufferGeometry, number>();
  racine.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g) usages.set(g, (usages.get(g) ?? 0) + 1);
  });
  let octets = 0;
  racine.traverse((o) => {
    if (!regroupable(o)) return;
    const sommets = o.geometry.getAttribute("position").count;
    if (sommets > SOMMETS_REPETES_MAX && usages.get(o.geometry)! > 1) return;
    const sous = porteur(o);
    if (sous === o) return;
    octets += sommets * 4 * Object.keys(o.geometry.attributes).reduce((n, nom) => n + ATTRIBUTS[nom]!, 0);
    if (octets > OCTETS_LOTS_MAX) return;
    const cle = `${sous.id}|${o.material.uuid}|${Object.keys(o.geometry.attributes).sort().join()}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`, lot = lots.get(cle);
    if (lot) lot.objets.push(o);
    else lots.set(cle, { sous, objets: [o] });
  });
  for (const { sous, objets } of lots.values()) if (objets.length > 1) sous.add(fusionner(rangerParVoisinage(objets), sous.matrixWorld.clone().invert()));
  racine.updateMatrixWorld(true);
}

/** Voisins dans l'espace, voisins dans le lot (ordre de Morton des centres) : les zones restent petites. */
function rangerParVoisinage<T extends THREE.Mesh>(lot: readonly T[]): T[] {
  const centres = lot.map((m) => {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld);
  });
  const boite = new THREE.Box3().setFromPoints(centres), cote = Math.max(...boite.getSize(new THREE.Vector3()).toArray()) || 1;
  const cles = centres.map((c) => {
    const [x, y, z] = c.sub(boite.min).divideScalar(cote).toArray().map((v) => Math.floor(v * 1023)) as [number, number, number];
    let cle = 0;
    for (let b = 9; b >= 0; b--) cle = cle * 8 + ((x >> b) & 1) * 4 + ((y >> b) & 1) * 2 + ((z >> b) & 1);
    return cle;
  });
  return lot.map((_, i) => i).sort((a, b) => cles[a]! - cles[b]! || a - b).map((i) => lot[i]!);
}

function fusionner(lot: readonly THREE.Mesh<THREE.BufferGeometry, THREE.Material>[], versPorteur: THREE.Matrix4): THREE.Mesh {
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
    place.multiplyMatrices(versPorteur, m.matrixWorld);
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
  const premier = (impact.object.userData[CLE_ZONE] as DonneesZone | undefined)?.premier ?? 0;
  const id = typeof impact.faceIndex === "number" ? lot.table.resoudre(premier + impact.faceIndex) : null;
  return id === null ? null : lot.objets.get(id) ?? null;
}

// ————————————————————————————————————————————————————————————— Zones

/** En dessous, un maillage part en entier : le découper coûterait plus de dessins qu'il n'épargne de triangles. */
const ELEMENTS_PAR_ZONE = 4096;
/** Au plus, par maillage : une vue d'ensemble les dessine toutes. */
const ZONES_MAX = 24;
const CLE_ZONE = "zone";
interface DonneesZone { readonly lot: number; readonly rang: number; readonly premier: number }

/** Suite de triangles (ou de segments) d'une géométrie ; `premier` : rang de son premier élément, à ajouter à un impact. */
interface Partie {
  readonly geometrie: THREE.BufferGeometry;
  readonly premier: number;
}

/** Parties déjà faites : l'endroit et l'envers d'un même maillage envoient les mêmes tampons à la carte graphique. */
const partiesFaites = new WeakMap<THREE.BufferGeometry, readonly Partie[]>();

/**
 * Part d'une géométrie, sommets `debut` à `fin` de l'ordre de dessin. Ses attributs sont des vues sur les tableaux
 * d'origine : rien n'est copié en mémoire vive, et chaque part se charge et se libère seule. Si ses triangles puisent
 * dans des sommets trop dispersés, elle garde les tampons entiers.
 */
function partieDe(g: THREE.BufferGeometry, debut: number, fin: number, pas: number): Partie {
  const position = g.getAttribute("position"), partie = new THREE.BufferGeometry(), v = new THREE.Vector3();
  let bas = debut, haut = fin;
  if (g.index) {
    bas = Infinity;
    haut = 0;
    for (let i = debut; i < fin; i++) {
      const k = g.index.getX(i);
      bas = Math.min(bas, k);
      haut = Math.max(haut, k + 1);
    }
  }
  const propre = haut - bas <= 2 * (fin - debut) && Object.values(g.attributes).every((x) => !(x as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute);
  if (propre) {
    for (const [nom, x] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) partie.setAttribute(nom, new THREE.BufferAttribute(x.array.subarray(bas * x.itemSize, haut * x.itemSize), x.itemSize, x.normalized));
    if (g.index) partie.setIndex(Array.from({ length: fin - debut }, (_, i) => g.index!.getX(debut + i) - bas));
  } else {
    for (const [nom, x] of Object.entries(g.attributes)) partie.setAttribute(nom, x);
    partie.setIndex(g.index).setDrawRange(debut, fin - debut);
  }
  const boite = new THREE.Box3(), sphere = new THREE.Sphere(), sommet = (i: number) => v.fromBufferAttribute(position, g.index ? g.index.getX(i) : i);
  for (let i = debut; i < fin; i++) boite.expandByPoint(sommet(i));
  boite.getCenter(sphere.center);
  for (let i = debut; i < fin; i++) sphere.radius = Math.max(sphere.radius, sphere.center.distanceToSquared(sommet(i)));
  // Arrondi des sommets : la sphère n'est jamais plus petite que la zone.
  sphere.radius = Math.sqrt(sphere.radius) * (1 + 1e-6) + 1e-6;
  partie.boundingBox = boite;
  partie.boundingSphere = sphere;
  return { geometrie: partie, premier: propre ? debut / pas : 0 };
}

/**
 * Zones d'un maillage ou d'un lot de segments : suites de triangles dans l'ordre d'origine, chacune avec sa sphère. Vide
 * si l'objet est petit, transparent ou déjà partiel : il se dessine alors en entier.
 */
export function decouperEnZones(o: THREE.Object3D, parZone = ELEMENTS_PAR_ZONE): (THREE.Mesh | THREE.LineSegments)[] {
  const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material> & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isLineSegments?: boolean };
  if ((!m.isMesh && !m.isLineSegments) || m.isInstancedMesh || m.isSkinnedMesh || m.children.length > 0 || !m.frustumCulled || Array.isArray(m.material) || m.material.transparent) return [];
  const g = m.geometry, position = g.getAttribute("position"), pas = m.isMesh ? 3 : 2;
  if (!position || g.groups.length > 0 || g.drawRange.count !== Infinity || g.drawRange.start !== 0 || Object.keys(g.morphAttributes).length > 0) return [];
  const sommets = g.index?.count ?? position.count, elements = Math.floor(sommets / pas), nombre = Math.min(ZONES_MAX, Math.floor(elements / parZone));
  if (nombre < 2) return [];
  let parties = partiesFaites.get(g);
  if (!parties) {
    const taille = Math.ceil(elements / nombre) * pas;
    parties = Array.from({ length: Math.ceil(sommets / taille) }, (_, i) => partieDe(g, i * taille, Math.min(sommets, (i + 1) * taille), pas));
    partiesFaites.set(g, parties);
  }
  return parties.map(({ geometrie, premier }, rang) => {
    const zone = m.clone(false) as THREE.Mesh;
    zone.geometry = geometrie;
    zone.userData = { ...m.userData, [CLE_ZONE]: { lot: m.id, rang, premier } satisfies DonneesZone };
    zone.onBeforeRender = (moteur, _scene, _camera, dessinee) => noterDessin(moteur, dessinee);
    zone.onBeforeShadow = (moteur, _objet, _camera, _ombre, dessinee) => noterDessin(moteur, dessinee);
    return zone;
  });
}

/**
 * Découpe les objets d'une scène, et ceux de chaque nœud `mobile`, que l'hôte déplacera ou cachera : le nœud reste, ses enfants
 * deviennent des zones. À appeler après `regrouperObjets`, avec la même règle.
 */
export function zonerScene(racine: THREE.Object3D, mobile: (o: THREE.Object3D) => boolean): void {
  const mobiles: THREE.Object3D[] = [];
  racine.traverse((o) => void (o !== racine && mobile(o) && mobiles.push(o)));
  zonerEnfants(racine, mobile);
  for (const m of mobiles) zonerEnfants(m, mobile);
}

/** Remplace, à leur place, les grands enfants d'un groupe par leurs zones. `garder` : enfants que l'hôte suit lui-même. */
export function zonerEnfants(groupe: THREE.Object3D, garder: (o: THREE.Object3D) => boolean = () => false): void {
  const suite = groupe.children.map((o) => (garder(o) ? [o] : [decouperEnZones(o), o].flat()));
  if (suite.every((l) => l.length === 1)) return;
  const enfants = suite.flatMap((l) => (l.length > 1 ? l.slice(0, -1) : l));
  groupe.remove(...suite.filter((l) => l.length > 1).map((l) => l[l.length - 1]!));
  groupe.children.length = 0;
  groupe.add(...enfants);
}

/** Ce que three.js trie avant de dessiner. */
type Element = Pick<THREE.RenderItem, "id" | "z" | "renderOrder" | "groupOrder" | "object"> & { readonly material: { readonly id: number }; readonly materialVariant?: number };
const zoneDe = (e: Element) => e.object.userData[CLE_ZONE] as DonneesZone | undefined;

/**
 * Tri des objets opaques : celui de three.js, sauf entre zones d'un même maillage, qui gardent l'ordre de ses triangles. Deux
 * faces confondues rendent ainsi la même couleur qu'avant la découpe, sous tous les angles.
 */
export function comparerOpaques(a: Element, b: Element): number {
  if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
  if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
  if (a.material.id !== b.material.id) return a.material.id - b.material.id;
  if (a.materialVariant !== b.materialVariant) return (a.materialVariant ?? 0) - (b.materialVariant ?? 0);
  const x = zoneDe(a), y = zoneDe(b);
  if (x || y) return (x?.lot ?? 0) - (y?.lot ?? 0) || (x?.rang ?? 0) - (y?.rang ?? 0);
  return a.z - b.z || a.id - b.id;
}

/** À appeler une fois sur le moteur de rendu de la vue. */
export function ordonnerZones(moteur: Pick<THREE.WebGLRenderer, "setOpaqueSort">): void {
  moteur.setOpaqueSort(comparerOpaques as unknown as Parameters<THREE.WebGLRenderer["setOpaqueSort"]>[0]);
}

// ————————————————————————————————————————————————————————————— Mémoire de la carte graphique

/** Images pendant lesquelles une zone sortie de la vue reste chargée : un aller-retour de caméra ne renvoie rien. */
const IMAGES_GARDEES = 60;
/** Ce que les zones peuvent occuper avant qu'on libère celles qui ne servent plus. */
export const OCTETS_ZONES_MAX = { ordinateur: 256e6, telephone: 64e6 } as const;

interface ZoneChargee { readonly octets: number; image: number }
type Moteur = Pick<THREE.WebGLRenderer, "info">;
const chargees = new WeakMap<object, Map<THREE.BufferGeometry, ZoneChargee>>();

const octetsDe = (g: THREE.BufferGeometry): number => [...Object.values(g.attributes), g.index].reduce((n, a) => n + (a?.array.byteLength ?? 0), 0);

function noterDessin(moteur: Moteur, g: THREE.BufferGeometry): void {
  let registre = chargees.get(moteur);
  if (!registre) chargees.set(moteur, (registre = new Map()));
  const deja = registre.get(g), image = moteur.info.render.frame;
  if (deja) {
    deja.image = image;
    return;
  }
  registre.set(g, { octets: octetsDe(g), image });
  const retirer = () => {
    registre.delete(g);
    g.removeEventListener("dispose", retirer);
  };
  g.addEventListener("dispose", retirer);
}

/**
 * Après une image : si les zones chargées dépassent le budget, libère les plus anciennement vues, jamais une zone encore
 * à l'image. Une zone qui revient est renvoyée à la carte avant d'être dessinée : l'image ne change pas. Rend les octets
 * encore chargés.
 */
export function libererZonesLointaines(moteur: Moteur, octetsMax: number): number {
  const registre = chargees.get(moteur);
  if (!registre) return 0;
  let total = 0;
  for (const z of registre.values()) total += z.octets;
  if (total <= octetsMax) return total;
  const image = moteur.info.render.frame;
  for (const [g, z] of [...registre].sort((a, b) => a[1].image - b[1].image)) {
    if (total <= octetsMax || image - z.image < IMAGES_GARDEES) break;
    total -= z.octets;
    g.dispose();
  }
  return total;
}
