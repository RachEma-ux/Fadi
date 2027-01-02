import {
  cleObjetDiagramme, decalagesEclates, preparerAxonometrie, type CalqueAxonometrie, type LectureAxonometrie, type SourceDiagramme,
  couleurLineaire, empaqueterGlbDiagramme, MATRICE_Z_HAUT_VERS_GLTF,
  axesVue, boiteVue, directionRegard, empriseImage, fenetreImage, placerOeil, type VueDiagramme,
} from "@parcours/geodata-model";

type RepereMetrique = Extract<SourceDiagramme["spatial"]["repereLocal"], { unite: "m" }>;

interface ObjetGlbDiagramme {
  readonly sourceObjetId: string;
  readonly positions: Float64Array;
  readonly indices: Uint32Array;
  readonly segments?: Uint32Array;
  readonly couleur: string;
  readonly opacite: number;
}

export interface SourceGlbDiagramme {
  readonly source: Pick<SourceDiagramme, "coucheId" | "versionId" | "empreinte">;
  readonly titreCalque: string;
  readonly licence: string;
  readonly attribution: string;
  readonly provenance: { readonly sourceId: string; readonly titre: string; readonly producteur: string };
}

interface CalqueGlbDiagramme extends SourceGlbDiagramme {
  readonly rang: number;
  readonly elevation: CalqueAxonometrie["elevation"];
  readonly objets: readonly ObjetGlbDiagramme[];
}

/** Scène déjà relue et qualifiée côté serveur. Zéro mètre représente la pose rassemblée. */
export interface SceneGlbDiagramme {
  readonly diagrammeId: string;
  readonly revision: number;
  readonly repere: RepereMetrique;
  readonly espacementM: number;
  readonly vue?: VueDiagramme;
  readonly calques: readonly CalqueGlbDiagramme[];
}

/** Utilise le même verdict et les mêmes maillages qualifiés que l’aperçu L06. */
export function preparerSceneGlb(lecture: LectureAxonometrie, sources: readonly SourceGlbDiagramme[],
  espacementM: number): SceneGlbDiagramme | null {
  const vue = preparerAxonometrie(lecture.definition, lecture.contexte, lecture.geometries);
  if (vue.etat !== "disponible") return null;
  const parCouche = new Map(sources.map(meta => [meta.source.coucheId, meta]));
  if (parCouche.size !== sources.length) return null;
  const calques: CalqueGlbDiagramme[] = [];
  for (const calque of vue.calques) {
    const source = parCouche.get(calque.coucheId);
    const preuve = lecture.contexte.couches.find(c => c.coucheId === calque.coucheId);
    if (!source || !preuve || source.source.versionId !== preuve.versionId || source.source.empreinte !== preuve.source.empreinte ||
        source.licence !== preuve.licence || source.attribution !== preuve.attribution) return null;
    calques.push({ ...source, rang: calque.rang, elevation: calque.elevation, objets: calque.objets });
  }
  return { diagrammeId: vue.diagrammeId, revision: vue.revision, repere: vue.repere, espacementM, calques, ...(vue.vue ? { vue: vue.vue } : {}) };
}

type Vec3 = [number, number, number];
type Json = Record<string, unknown>;
interface Noeud {
  name: string;
  children?: number[];
  mesh?: number;
  matrix?: readonly number[];
  translation?: Vec3;
  camera?: number;
  extras: Json;
}

const RACINE_Y_HAUT = Array.from({ length: 16 }, (_, i) => MATRICE_Z_HAUT_VERS_GLTF[(i % 4) * 4 + Math.floor(i / 4)]!);

export class SurfaceGlbInrepresentable extends RangeError {}

/** Vérification de la surface réellement encodée, après l'arrondi des coordonnées. */
function verifierFaces(positions: Float32Array, indices: Uint32Array) {
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3;
    const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
    if (uy * vz === uz * vy && uz * vx === ux * vz && ux * vy === uy * vx)
      throw new SurfaceGlbInrepresentable();
  }
}

function verifierSegments(positions: Float32Array, segments: Uint32Array) {
  for (let i = 0; i < segments.length; i += 2) {
    const a = segments[i]! * 3, b = segments[i + 1]! * 3;
    if (positions[a] === positions[b] && positions[a + 1] === positions[b + 1] && positions[a + 2] === positions[b + 2])
      throw new SurfaceGlbInrepresentable();
  }
}

/**
 * Caméra du fichier (GEO-099) : le point de vue enregistré avec le diagramme (GEO-100), sinon celui de l'ouverture de l'aperçu,
 * en projection parallèle depuis le sud-est. Elle est posée dans le repère local (est, nord, haut), comme les calques.
 * glTF ne sait pas décaler l'image d'une vue à points de fuite : l'œil et les points de fuite sont gardés, l'image est élargie.
 */
function cameraFichier(calques: readonly CalqueGlbDiagramme[], decalages: readonly number[], vue: VueDiagramme | undefined) {
  const nuages = calques.flatMap((calque, i) => calque.objets.map(({ positions }) => ({ positions, ecartM: decalages[i]! })));
  const rassembles = nuages.map(({ positions }) => ({ positions }));
  if (vue && vue.type !== "axonometrie") {
    const oeil = placerOeil(rassembles, vue.azimutDeg, vue.hauteurOeilM);
    const { gauche, droite, bas, haut } = fenetreImage(empriseImage(rassembles, vue.azimutDeg, oeil), vue, 1);
    const demi = Math.max(-gauche, droite, -bas, haut);
    return {
      camera: { type: "perspective", perspective: { aspectRatio: 1, yfov: 2 * Math.atan(demi), znear: oeil.proche, zfar: oeil.lointain } },
      matrix: matriceCamera(axesVue(vue.azimutDeg), oeil.position),
      extras: { projection: vue.type === "un-point" ? "1 point de fuite" : "2 points de fuite", hauteurOeilM: vue.hauteurOeilM, directionDeg: directionRegard(vue.azimutDeg) },
    };
  }
  const scene = boiteVue(nuages), axes = axesVue(vue?.azimutDeg ?? 315, vue?.elevationDeg ?? ELEVATION_OUVERTURE_DEG);
  const reference = vue ? boiteVue(rassembles) : scene, [x, y] = vue?.cadre ?? [0, 0];
  const cible = reference.centre.map((v, i) => v + reference.rayon * (x * axes.droite[i]! + y * axes.haut[i]!));
  // Rayon de la scène écartée, vu de la cible : les deux plans la tiennent toujours.
  const portee = scene.rayon + Math.hypot(...scene.centre.map((v, i) => v - cible[i]!));
  const demi = reference.rayon * 1.12 / (vue?.zoom ?? 1);
  return {
    camera: { type: "orthographic", orthographic: { xmag: demi, ymag: demi, znear: portee, zfar: portee * 6 } },
    matrix: matriceCamera(axes, cible.map((v, i) => v + axes.arriere[i]! * portee * 3)),
    extras: { projection: "axonométrie", directionDeg: directionRegard(vue?.azimutDeg ?? 315) },
  };
}

/** Hauteur d'une vue isométrique : la même inclinaison sur les trois axes. */
const ELEVATION_OUVERTURE_DEG = Math.atan(Math.SQRT1_2) * 180 / Math.PI;
/** Colonnes : droite, haut de l'image, arrière (de la cible vers l'œil), position. */
const matriceCamera = ({ droite, haut, arriere }: ReturnType<typeof axesVue>, position: readonly number[]) =>
  [...droite, 0, ...haut, 0, ...arriere, 0, ...position, 1];

function positionsLocales(positions: Float64Array) {
  // Les petites distances gardent leur résolution dans les accesseurs Float32.
  // La position de départ reste portée par le nœud en mètres du repère local.
  const origine: Vec3 = [positions[0]!, positions[1]!, positions[2]!];
  const valeurs = new Float32Array(positions.length);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axe = i % 3;
    const locale = Math.fround(positions[i]! - origine[axe]!);
    if (!Number.isFinite(locale)) throw new RangeError("Position hors de la précision du GLB");
    valeurs[i] = locale;
    min[axe] = Math.min(min[axe]!, locale);
    max[axe] = Math.max(max[axe]!, locale);
  }
  return { origine, valeurs, min, max };
}

/** Met en scène les triangles attestés sans requalifier leurs données ni décider de leur remise. */
export function exporterGlbDiagramme(scene: SceneGlbDiagramme): Uint8Array {
  const calques = [...scene.calques].sort((a, b) => a.rang - b.rang);
  const decalages = decalagesEclates(calques.map(c => c.rang), scene.espacementM);
  if (!decalages || decalages.some(z => !Number.isFinite(Math.fround(z))) || !calques.some(c => c.objets.length))
    throw new RangeError("Présentation GLB indisponible");

  const refRepere = scene.repere;
  const noeuds: Noeud[] = [];
  const maillages: Json[] = [];
  const matieres: Json[] = [];
  const vues: Json[] = [];
  const accesseurs: Json[] = [];
  const morceaux: Uint8Array[] = [];
  const indexMatieres = new Map<string, number>();
  const calquesEcrits = new Set<string>();
  const objetsEcrits = new Set<string>();
  let longueur = 0;

  const enfants: number[] = [];
  noeuds.push({ name: scene.diagrammeId, children: enfants, matrix: RACINE_Y_HAUT, extras: {
    diagrammeId: scene.diagrammeId, revision: scene.revision, espacementM: scene.espacementM,
    repere: { id: refRepere.id, origine: refRepere.origine, axes: refRepere.axes, unite: refRepere.unite,
      transformation: { id: refRepere.transformation.id, version: refRepere.transformation.version } },
  } });

  function vue(table: Float32Array | Uint32Array, target: number): number {
    const index = vues.length;
    vues.push({ buffer: 0, byteOffset: longueur, byteLength: table.byteLength, target });
    morceaux.push(new Uint8Array(table.buffer, table.byteOffset, table.byteLength));
    longueur += table.byteLength;
    return index;
  }

  function matiere(couleur: string, opacite: number): number {
    const cle = couleur + ":" + opacite;
    const existante = indexMatieres.get(cle);
    if (existante !== undefined) return existante;
    const index = matieres.length;
    matieres.push({
      pbrMetallicRoughness: { baseColorFactor: [...couleurLineaire(couleur), opacite] },
      doubleSided: true, extensions: { KHR_materials_unlit: {} }, ...(opacite < 1 ? { alphaMode: "BLEND" } : {}),
    });
    indexMatieres.set(cle, index);
    return index;
  }

  for (const [i, calque] of calques.entries()) {
    const { coucheId, versionId, empreinte } = calque.source;
    if (!coucheId || !versionId || calquesEcrits.has(coucheId) || calques[i - 1]?.rang === calque.rang)
      throw new RangeError("Couche d’export ambiguë");
    calquesEcrits.add(coucheId);
    const noeudsCalque: number[] = [];
    enfants.push(noeuds.length);
    const { sourceId, titre, producteur } = calque.provenance;
    noeuds.push({ name: coucheId, children: noeudsCalque, translation: [0, 0, decalages[i]!], extras: {
      coucheId, versionId, empreinte, rang: calque.rang, titre: calque.titreCalque,
      attribution: calque.attribution, licence: calque.licence,
      elevation: calque.elevation, provenance: { sourceId, titre, producteur },
      ...(calque.elevation.mode === "planimetrique" ? { altitude: { etat: "non évaluée" } } : {}),
    } });

    for (const objet of calque.objets) {
      const { sourceObjetId, positions, segments, couleur, opacite } = objet;
      const indices = segments ?? objet.indices, taille = segments ? 2 : 3;
      const objetId = cleObjetDiagramme(coucheId, versionId, sourceObjetId);
      const sommets = positions.length / 3;
      if (!sourceObjetId.trim() || objetsEcrits.has(objetId) || sommets < taille || !Number.isInteger(sommets)
        || !indices.length || indices.length % taille !== 0 || (segments && objet.indices.length) || indices.some(n => n >= sommets)
        || !/^#[0-9a-f]{6}$/i.test(couleur) || !Number.isFinite(opacite) || opacite <= 0 || opacite > 1)
        throw new RangeError("Objet d’export non qualifié");
      objetsEcrits.add(objetId);
      const p = positionsLocales(positions);
      if (segments) verifierSegments(p.valeurs, segments); else verifierFaces(p.valeurs, indices);
      const position = accesseurs.push({ bufferView: vue(p.valeurs, 34962), componentType: 5126,
        count: sommets, type: "VEC3", min: p.min, max: p.max }) - 1;
      const triangles = accesseurs.push({ bufferView: vue(indices, 34963), componentType: 5125,
        count: indices.length, type: "SCALAR" }) - 1;
      const mesh = maillages.push({ primitives: [{ attributes: { POSITION: position }, indices: triangles,
        material: matiere(couleur, opacite), ...(segments ? { mode: 1 } : {}) }] }) - 1;
      noeudsCalque.push(noeuds.length);
      noeuds.push({ name: objetId, mesh, translation: p.origine, extras: { objetId, sourceObjetId, coucheId, versionId } });
    }
  }

  const { camera, matrix, extras } = cameraFichier(calques, decalages, scene.vue);
  enfants.push(noeuds.length);
  noeuds.push({ name: "camera", camera: 0, matrix, extras });

  return empaqueterGlbDiagramme({
    asset: { version: "2.0", generator: "Fadi GeoData" }, extensionsUsed: ["KHR_materials_unlit"],
    scene: 0, scenes: [{ nodes: [0] }], nodes: noeuds, cameras: [camera], meshes: maillages, materials: matieres,
    buffers: [{ byteLength: longueur }], bufferViews: vues, accessors: accesseurs,
  }, morceaux, longueur);
}
