/**
 * F15, lot 4b : export glTF 2.0 binaire (.glb) d'une Planche, sans dépendance. Le fichier garde ce que l'OBJ et le STL
 * perdent : la hiérarchie des groupes et des composants (un nœud par occurrence, avec son nom et sa pose), un maillage
 * partagé par composant (posé à chaque emplacement), les matières (nom et couleur, opacité). Mètres ; le glTF est Y vers
 * le haut par définition : la Planche (Z vers le haut) est tournée par le nœud racine, (x, y, z) → (x, z, −y), l'inverse
 * exact de `matriceAxe("y")` de l'import (#519), si bien que l'aller-retour rend les mêmes coordonnées.
 *
 * Laissé de côté et compté (jamais en silence) : arêtes libres, annotations (`omisExport`), faces ou objets masqués,
 * image des matières texturées (seule la scène de présentation la demande : `textures`), matière du verso (une face glTF n'a qu'une matière : celle du recto est écrite, la face est double face). Reproductible :
 * même modèle, mêmes octets.
 */
import { normalesLisses } from "./lissage.js";
import type { Contexte, Face, Id, Matrice4, Modele } from "./geometrie-libre.js";
import { positionsFace } from "./geometrie-libre.js";
import { coordonneesCalees, decalerCalage } from "./calage-texture.js";
import { triangulerFaceControlee } from "./maillage.js";
import type { TextureMatiere } from "./textures.js";
import { situesDe } from "./copie-sans-position.js";
import { maillageFerme, omisExport, type OmisExport } from "./echanges.js";
import { modeleCompte } from "./variantes-vue.js";
import { mentionsTerrainSite } from "./origine-objets.js";

export interface ExportGltf {
  /** Fichier .glb complet. */
  readonly octets: Uint8Array;
  /** Nœuds portant un maillage (occurrences et géométrie libre). */
  readonly objets: number;
  readonly triangles: number;
  /** Matières écrites (nom, couleur). */
  readonly matieres: number;
  /** Groupes écrits (nœuds de genre groupe, imbriqués compris). */
  readonly groupes: number;
  /** Composants écrits une fois et posés plusieurs fois (définitions de genre composant au maillage partagé). */
  readonly composants: number;
  /** Faces dont la matière du verso diffère du recto : seul le recto est écrit. */
  readonly versoOmis: number;
  /** Matières portées seulement par des versos : non écrites (comptées « omises » au rapport). */
  readonly matieresOmises: number;
  readonly omis: OmisExport;
  /** Maillages écrits qui ne sont pas fermés (surfaces) : jamais présentés comme volumes. */
  readonly nonEtanches: number;
  /** Parmi eux, ceux dont une face n'a pas de triangulation exacte (faces sans aucun triangle comprises). */
  readonly nonMesurables: number;
}

/** Planche (Z vers le haut) → glTF (Y vers le haut), lignes ; inverse de `matriceAxe("y")` de formats-3d.ts. */
export const MATRICE_VERS_GLTF: Matrice4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

const IDENT: Matrice4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const estIdentite = (m: Matrice4): boolean => m.every((x, i) => Math.abs(x - (IDENT[i] as number)) < 1e-12);
/** glTF : matrices en colonnes ; la Planche : en lignes. */
const colonnes = (m: Matrice4): number[] => [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15].map((i) => (Math.abs(m[i] ?? 0) < 1e-15 ? 0 : (m[i] ?? 0)));

/** sRGB (#rrggbb) → composante linéaire (glTF `baseColorFactor`). */
function lineaire(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = h ? parseInt(h[1] as string, 16) : 0xcccccc;
  const c = (x: number) => {
    const s = x / 255;
    return Math.round((s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * 1e6) / 1e6;
  };
  return [c((v >> 16) & 255), c((v >> 8) & 255), c(v & 255)];
}

/** Matière texturée telle que la vue la montre : opaque (une matière translucide garde sa couleur). */
export function matiereTexturee(m: Modele, id: Id | null): TextureMatiere | null {
  const mat = id === null ? undefined : m.annotations?.materiaux[id];
  return mat?.texture && (mat.opacite ?? 1) >= 1 ? mat.texture : null;
}

interface Primitive {
  readonly materiau: Id | null;
  readonly uv: number[];
  readonly positions: number[];
  readonly normales: number[];
  readonly indices: number[];
}

/** Faces visibles d'un contexte, rangées par matière effective (recto, sinon celle héritée de l'objet). */
function primitivesDe(c: Contexte, herite: Id | null, versoOmis: { n: number; ids: Set<Id> }, textureDe: (id: Id | null) => TextureMatiere | null, d: Decalage): { readonly primitives: Primitive[]; readonly inexactes: number } {
  let inexactes = 0;
  const parMatiere = new Map<string, Primitive>();
  const faces = Object.values(c.faces)
    .filter((f) => !f.masquee)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const f of faces) {
    const materiau = f.materiauRecto ?? herite;
    if (f.materiauVerso !== undefined && f.materiauVerso !== materiau) {
      versoOmis.n++;
      versoOmis.ids.add(f.materiauVerso);
    }
    const cle = materiau ?? "";
    let p = parMatiere.get(cle);
    if (!p) {
      p = { materiau, uv: [], positions: [], normales: [], indices: [] };
      parMatiere.set(cle, p);
    }
    if (!ajouterFace(c, f, p, textureDe(materiau), d)) inexactes++;
  }
  return { primitives: [...parMatiere.keys()].sort().map((k) => parMatiere.get(k) as Primitive).filter((p) => p.indices.length > 0), inexactes };
}

/** Ajoute les triangles de la face ; `false` si elle n'est pas recouverte exactement (à déclarer, jamais tu). */
function ajouterFace(c: Contexte, f: Face, p: Primitive, t: TextureMatiere | null, d: Decalage): boolean {
  const { exterieur, trous } = positionsFace(c, f);
  const { triangles: tri, exacte } = triangulerFaceControlee(exterieur, trous, f.normale);
  if (tri.length === 0) return exacte;
  const base = p.positions.length / 3;
  const l = Math.hypot(f.normale.x, f.normale.y, f.normale.z) || 1;
  const lisses = normalesLisses(c).get(f.id);
  [...exterieur, ...trous.flat()].forEach((q, i) => {
    const n = lisses?.[i];
    p.positions.push(q.x, q.y, q.z);
    if (n) p.normales.push(n.x, n.y, n.z);
    else p.normales.push(f.normale.x / l, f.normale.y / l, f.normale.z / l);
  });
  if (t) {
    // Le calage est écrit dans le contexte d'origine ; les sommets ont été ramenés près de l'origine.
    const calage = f.calage && decalerCalage(f.calage, { x: d[0], y: d[1], z: d[2] });
    const points = [...exterieur, ...trous.flat()];
    const uv = coordonneesCalees(exterieur, f.normale, t, calage, points) ?? points.flatMap(() => [0, 0]);
    // Motif répété : les tours entiers ne changent rien et coûteraient de la précision. glTF compte v vers le bas.
    // Un placement lu dans un fichier garde les siens : une autre image de la matière peut s'y répéter à un autre pas.
    const [u0, v0] = calage?.projection === "fichier" ? [0, 1] : [Math.floor(minimum(uv, 0)), Math.floor(minimum(uv, 1))];
    for (let i = 0; i < uv.length; i += 2) p.uv.push(uv[i]! - u0, v0 - uv[i + 1]!);
  }
  for (const i of tri) p.indices.push(base + i);
  return exacte;
}

const minimum = (uv: readonly number[], k: 0 | 1): number => {
  let m = Infinity;
  for (let i = k; i < uv.length; i += 2) m = Math.min(m, uv[i]!);
  return m;
};

type Decalage = readonly [number, number, number];
type Json = Record<string, unknown>;

/** Coin bas, arrondi au mètre, des sommets des faces visibles de la racine ; [0, 0, 0] s'il est déjà proche de l'origine. */
function coinBas(c: Contexte): [number, number, number] {
  const min = [Infinity, Infinity, Infinity];
  for (const f of Object.values(c.faces)) {
    if (f.masquee) continue;
    for (const id of f.exterieur) {
      const p = c.sommets[id]?.position;
      if (!p) continue;
      min[0] = Math.min(min[0] as number, p.x);
      min[1] = Math.min(min[1] as number, p.y);
      min[2] = Math.min(min[2] as number, p.z);
    }
  }
  if (!Number.isFinite(min[0]) || min.every((x) => Math.abs(x as number) < 1000)) return [0, 0, 0];
  return [Math.floor(min[0] as number), Math.floor(min[1] as number), Math.floor(min[2] as number)];
}

/** Copie de la racine sans occurrences, sommets décalés de −d. */
function decaler(c: Contexte, d: readonly [number, number, number]): Contexte {
  if (!d[0] && !d[1] && !d[2]) return { ...c, occurrences: {} };
  const sommets = Object.fromEntries(Object.entries(c.sommets).map(([k, s]) => [k, { ...s, position: { x: s.position.x - d[0], y: s.position.y - d[1], z: s.position.z - d[2] } }]));
  return { ...c, sommets, occurrences: {} };
}

/**
 * X-360 : racine des abords de la présentation (terrain chargé depuis GeoData, groupe des bâtiments voisins), marquée
 * `extras.fadi.abords` pour que le lecteur et la scène les reconnaissent (obstacles de lumière, coupe d'étage).
 */
const estRacineAbords = (o: { readonly donnees?: Readonly<Record<string, unknown>> | undefined }): boolean =>
  !!o.donnees?.["terrain-site"] || (o.donnees?.["site"] as { abords?: unknown } | undefined)?.abords === "voisins";

/**
 * Écrit la Planche en glTF binaire. `nom` = nom de la scène et du nœud racine. `textures` : matières dont l'image sera
 * posée ensuite (`scene-presentation.ts`) ; leurs faces reçoivent leurs coordonnées de texture et la matière est rendue
 * blanche, repérée par `extras.fadi.matiere`. `calques` : objets du premier niveau dont le nœud porte un calque animé du lecteur.
 */
export function exporterGltf(m: Modele, nom = "Planche", textures: ReadonlySet<Id> = new Set(), calquesPresentation?: ReadonlyMap<Id, string>): ExportGltf {
  m = modeleCompte(m);
  const textureDe = (id: Id | null) => (id !== null && textures.has(id) ? matiereTexturee(m, id) : null);
  const morceaux: Uint8Array[] = [];
  let longueur = 0;
  const vues: Json[] = [];
  const accesseurs: Json[] = [];
  const maillages: Json[] = [];
  const noeuds: Json[] = [];
  const indexMatiere = new Map<Id, number>();
  const matieres: Json[] = [];
  const versoOmis = { n: 0, ids: new Set<Id>() };
  let triangles = 0;
  let objets = 0;
  let nonEtanches = 0;
  let nonMesurables = 0;
  let groupes = 0;

  const vue = (donnees: ArrayBuffer, cible: number): number => {
    const octets = new Uint8Array(donnees);
    vues.push({ buffer: 0, byteOffset: longueur, byteLength: octets.byteLength, target: cible });
    morceaux.push(octets);
    longueur += octets.byteLength;
    const reste = (4 - (longueur % 4)) % 4;
    if (reste) {
      morceaux.push(new Uint8Array(reste));
      longueur += reste;
    }
    return vues.length - 1;
  };
  const matiere = (id: Id | null): number | undefined => {
    if (id === null) return undefined;
    const mat = m.annotations?.materiaux[id];
    if (!mat) return undefined;
    const deja = indexMatiere.get(id);
    if (deja !== undefined) return deja;
    // Ces valeurs de rendu ne sont pas des valeurs déclarées : le fichier le dit, et l'import de Fadi les laisse « non évaluées ».
    const nonEvalue = (["rugosite", "metal"] as const).filter((k) => mat.surface?.[k] === undefined);
    const fadi = { ...(textureDe(id) ? { matiere: id } : {}), ...(nonEvalue.length ? { nonEvalue } : {}) };
    const opacite = mat.opacite !== undefined && mat.opacite < 1 ? mat.opacite : 1;
    matieres.push({
      name: mat.nom,
      pbrMetallicRoughness: { baseColorFactor: [...(textureDe(id) ? [1, 1, 1] : lineaire(mat.couleur)), opacite], metallicFactor: mat.surface?.metal ?? 0, roughnessFactor: mat.surface?.rugosite ?? 0.9 },
      doubleSided: true,
      ...(opacite < 1 ? { alphaMode: "BLEND" } : {}),
      ...(Object.keys(fadi).length ? { extras: { fadi } } : {}),
    });
    indexMatiere.set(id, matieres.length - 1);
    return matieres.length - 1;
  };
  /** Un maillage glTF pour un contexte (ses faces propres seulement) ; `null` s'il n'a aucune face visible. */
  const maillage = (c: Contexte, herite: Id | null, nomMaillage: string, d: Decalage): number | null => {
    const { primitives: prims, inexactes } = primitivesDe(c, herite, versoOmis, textureDe, d);
    if (inexactes) nonMesurables++;
    if (inexactes && prims.length === 0) nonEtanches++;
    if (prims.length === 0) return null;
    const sortie: Json[] = [];
    const tousPos: number[] = [];
    const tousTri: number[] = [];
    for (const p of prims) {
      const n = p.positions.length / 3;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 3; k++) {
          const v = Math.fround(p.positions[i * 3 + k] as number);
          if (v < (min[k] as number)) min[k] = v;
          if (v > (max[k] as number)) max[k] = v;
        }
      const vp = vue(new Float32Array(p.positions).buffer, 34962);
      accesseurs.push({ bufferView: vp, componentType: 5126, count: n, type: "VEC3", min, max });
      const ap = accesseurs.length - 1;
      const vn = vue(new Float32Array(p.normales).buffer, 34962);
      accesseurs.push({ bufferView: vn, componentType: 5126, count: n, type: "VEC3" });
      const an = accesseurs.length - 1;
      let at: number | undefined;
      if (p.uv.length) {
        accesseurs.push({ bufferView: vue(new Float32Array(p.uv).buffer, 34962), componentType: 5126, count: n, type: "VEC2" });
        at = accesseurs.length - 1;
      }
      const vi = vue(new Uint32Array(p.indices).buffer, 34963);
      accesseurs.push({ bufferView: vi, componentType: 5125, count: p.indices.length, type: "SCALAR" });
      const ai = accesseurs.length - 1;
      const mi = matiere(p.materiau);
      sortie.push({ attributes: { POSITION: ap, NORMAL: an, ...(at !== undefined ? { TEXCOORD_0: at } : {}) }, indices: ai, mode: 4, ...(mi !== undefined ? { material: mi } : {}) });
      const base = tousPos.length / 3;
      // Ajout un à un : un étalement (`push(...)`) dépasse la limite d'arguments du moteur sur un gros maillage.
      for (const x of p.positions) tousPos.push(x);
      for (const i of p.indices) tousTri.push(base + i);
    }
    if (inexactes || !maillageFerme(tousPos, tousTri)) nonEtanches++;
    maillages.push({ name: nomMaillage, primitives: sortie });
    return maillages.length - 1;
  };

  // Un maillage par (définition, matière héritée) : un composant posé plusieurs fois n'est écrit qu'une fois.
  // Chaque définition est ramenée près de l'origine comme la géométrie libre (précision float32 en coordonnées
  // projetées) ; le décalage est porté par un nœud enfant qui tient le maillage, les enfants gardent leur pose.
  const parDefinition = new Map<string, { mi: number | null; d: [number, number, number] }>();
  const poses = new Map<Id, number>();
  const situes = situesDe(m);
  const noeud = (c: Contexte, herite: Id | null, profondeur: number): number[] => {
    if (profondeur > 32) return [];
    const enfants: number[] = [];
    const occs = Object.values(c.occurrences)
      .filter((o) => !o.masquee)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const o of occs) {
      const d = m.definitions[o.definition];
      if (!d) continue;
      const mat = o.materiau ?? herite;
      const cle = `${d.id}|${mat ?? ""}`;
      let ecrit = parDefinition.get(cle);
      if (ecrit === undefined) {
        const dec = coinBas(d.contenu);
        ecrit = { mi: maillage(decaler(d.contenu, dec), mat, d.nom, dec), d: dec };
        parDefinition.set(cle, ecrit);
      }
      const mi = ecrit.mi;
      const [dx, dy, dz] = ecrit.d;
      const decale = dx !== 0 || dy !== 0 || dz !== 0;
      if (mi !== null) {
        objets++;
        if (d.genre === "composant") poses.set(d.id, (poses.get(d.id) ?? 0) + 1);
        triangles += (maillages[mi] as { primitives: { indices: number }[] }).primitives.reduce((s, p) => s + ((accesseurs[p.indices] as { count: number }).count / 3), 0);
      }
      if (d.genre === "groupe") groupes++;
      const sous = noeud(d.contenu, mat, profondeur + 1);
      if (mi !== null && decale) {
        noeuds.push({ name: d.nom, mesh: mi, translation: [dx, dy, dz] });
        sous.unshift(noeuds.length - 1);
      }
      const calque = profondeur === 0 ? calquesPresentation?.get(o.id) : undefined;
      noeuds.push({
        name: o.nom ?? d.nom,
        ...(estIdentite(o.transformation) ? {} : { matrix: colonnes(o.transformation) }),
        ...(mi !== null && !decale ? { mesh: mi } : {}),
        ...(sous.length ? { children: sous } : {}),
        extras: { genre: d.genre, ...(situes.objet(o) || situes.libre(d) ? { situe: true } : {}), ...(calque || estRacineAbords(o) ? { fadi: { ...(calque ? { calquePresentation: calque } : {}), ...(estRacineAbords(o) ? { abords: true } : {}) } } : {}) },
      });
      enfants.push(noeuds.length - 1);
    }
    return enfants;
  };

  const enfants = noeud(m.racine, null, 0);
  // Géométrie libre : sommets ramenés près de l'origine (décalage porté par le nœud, en double précision), sinon des
  // coordonnées projetées (E ≈ 2 600 000 m) perdraient leurs centimètres en float32.
  const decalage = coinBas(m.racine);
  const libre = maillage(decaler(m.racine, decalage), null, "Géométrie libre", decalage);
  if (libre !== null) {
    objets++;
    triangles += (maillages[libre] as { primitives: { indices: number }[] }).primitives.reduce((s, p) => s + ((accesseurs[p.indices] as { count: number }).count / 3), 0);
    const [dx, dy, dz] = decalage;
    noeuds.push({ name: "Géométrie libre", mesh: libre, ...(dx || dy || dz ? { translation: [dx, dy, dz] } : {}), ...(situes.libre(null) ? { extras: { situe: true, faces: Object.keys(m.racine.faces).length } } : {}) });
    enfants.push(noeuds.length - 1);
  }
  noeuds.push({ name: nom, matrix: colonnes(MATRICE_VERS_GLTF), ...(enfants.length ? { children: enfants } : {}) });
  const racine = noeuds.length - 1;

  const mentions = mentionsTerrainSite(m);
  const json: Json = {
    asset: { version: "2.0", generator: "Fadi Planche (sandbox-planche-model)", ...(mentions.length ? { copyright: mentions.join(" ; ") } : {}) },
    scene: 0,
    scenes: [{ name: nom, nodes: [racine] }],
    nodes: noeuds,
    ...(maillages.length ? { meshes: maillages } : {}),
    ...(matieres.length ? { materials: matieres } : {}),
    ...(accesseurs.length ? { accessors: accesseurs, bufferViews: vues, buffers: [{ byteLength: longueur }] } : {}),
  };
  const octets = empaqueterGlb(json, morceaux, longueur);
  const composants = [...poses.values()].filter((n) => n > 1).length;
  const matieresOmises = [...versoOmis.ids].filter((id) => !indexMatiere.has(id) && m.annotations?.materiaux[id]).length;
  return { octets, objets, triangles, matieres: matieres.length, groupes, composants, versoOmis: versoOmis.n, matieresOmises, omis: omisExport(m), nonEtanches, nonMesurables };
}

/** En-tête GLB (12 octets), bloc JSON complété d'espaces, bloc BIN complété de zéros, tous alignés sur 4. */
export function empaqueterGlb(json: Json, morceaux: readonly Uint8Array[], longueurBin: number): Uint8Array {
  const texte = new TextEncoder().encode(JSON.stringify(json));
  const jsonLong = Math.ceil(texte.byteLength / 4) * 4;
  const binLong = longueurBin > 0 ? Math.ceil(longueurBin / 4) * 4 : 0;
  const total = 12 + 8 + jsonLong + (binLong > 0 ? 8 + binLong : 0);
  const sortie = new Uint8Array(total);
  const dv = new DataView(sortie.buffer);
  dv.setUint32(0, 0x46546c67, true); // « glTF »
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLong, true);
  dv.setUint32(16, 0x4e4f534a, true); // « JSON »
  sortie.set(texte, 20);
  sortie.fill(0x20, 20 + texte.byteLength, 20 + jsonLong);
  if (binLong > 0) {
    let o = 20 + jsonLong;
    dv.setUint32(o, binLong, true);
    dv.setUint32(o + 4, 0x004e4942, true); // « BIN »
    o += 8;
    for (const m of morceaux) {
      sortie.set(m, o);
      o += m.byteLength;
    }
  }
  return sortie;
}
