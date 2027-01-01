/**
 * Scène de présentation (cas 4, lot C2, volet P, étape 2 ; maquette `familles/C2-Presentation/maquettes/
 * c2-p2-scene-presentation.png`, validée le 29.11.2026, point 58). Pur : ni DOM ni Three.js.
 *
 * Le bâtiment préparé pour le lecteur de présentation (étape 3) et la publication (étape 5), et téléchargeable en .glb :
 * - la maquette écrite par l'export glTF de F15 (`exporterGltf` : hiérarchie, composants, matières, mètres, Y vers le
 *   haut par le nœud racine) ;
 * - une **caméra** par plan du plan de vol accepté (nœuds enfants de la racine, donc dans le repère de la Planche) ;
 * - une **étiquette** par local mesuré (nœud sans maillage au centre du local : numéro, nom, surface calculée ou `null`
 *   = non évaluée, niveau) ;
 * - une étiquette d'**objet** pour la porte d'entrée du plan de vol et les baies vitrées des locaux (`etiquettes-objets.ts`) ;
 * - dans `scenes[0].extras.fadi` : le format, la version (complète ou allégée), le nom, le champ de vision, les plans
 *   (nature, référence, caméra, plage de progression, texte, station, visée, durée, nom du local ou du niveau, coupe) ; aucun texte d'interface (le lecteur compose les titres).
 * Les objets lus d'une source géographique sont marqués (`extras.situe`) et la scène le dit (`extras.fadi.objetsSitues`) :
 * une présentation montrée aux membres d'un projet part sans eux (`presentation-sans-position.ts`).
 * Deux versions : **complète** (ordinateur) et **allégée** (téléphone) : au-delà du budget de triangles, chaque maillage
 * est réduit (réduction de maillage du cas 4, `reduireMaillageIndexe`) dans la proportion du budget ; un maillage dont
 * l'écart réel dépasserait l'écart admis est gardé tel quel et compté : le budget non atteint est dit, jamais caché.
 * Textures (F12) : l'application remet l'image de chaque matière texturée, réduite pour chaque version, en PNG ou JPEG (lus
 * par Blender) ; une matière dont l'image manque garde sa couleur et est comptée. La compression de la géométrie
 * (meshopt) se fait côté application, sur le résultat de `glbDeScene`.
 */
import { normalesParAngle } from "./lissage.js";
import type { PlacementImage } from "./surface-matiere.js";
import { IDENTITE, type Id, type Modele } from "./geometrie-libre.js";
import { exporterGltf, matiereTexturee } from "./echanges-gltf.js";
import type { TypeImageTexture } from "./textures.js";
import { MARQUE_SITUES } from "./copie-sans-position.js";
import { calquesDuModele, lireAnimationCalquesC2, LOCAUX_PAR_CALQUE_MAX, type AnimationCalquesC2 } from "./presentation-calques.js";
import { type ChoixAbords, modeleAvecAbords } from "./abords-presentation.js";
import { locauxTries, mesurerLocal } from "./locaux.js";
import { aireFaceMonde } from "./metres.js";
import { niveauxTries } from "./niveaux.js";
import { ecartMaillages, reduireMaillageIndexe } from "./maillage-reduction.js";
import { type ObjetEtiquete, objetsDeLaScene } from "./etiquettes-objets.js";
import { type NaturePlanVol, planDeVolPresente, plagesDuPlan } from "./plan-de-vol.js";
import { avancerFacesPeintes, ecarterObjetsSitues, coupesDesEtages, fermerLesBords, locauxDesCalques, retirerSurfacesEnDouble } from "./scene-surfaces.js";
import { modeleCompte } from "./variantes-vue.js";
import { type Vec3, cross, dot, len, scale, sub } from "./vecteur.js";

export const FORMAT_SCENE_PRESENTATION = "fadi-scene-presentation/1";
/** Budget de la version allégée (décision du 29.11.2026, point 58) : 30 000 triangles, écart au modèle 2 cm au plus. */
export const BUDGET_TRIANGLES_ALLEGEE = 30000;
export const ECART_ALLEGEE = 0.02;
/** Arêtes vives gardées par la réduction (angle dièdre, degrés). */
const ANGLE_VIF = 30;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

/** glTF décomposé : JSON et bloc binaire (un seul tampon). */
export interface GltfDecompose {
  readonly json: Json;
  readonly bin: Uint8Array;
}

export interface PlanScene {
  readonly nature: NaturePlanVol;
  readonly ref?: Id;
  /** Index du nœud caméra. */
  readonly camera: number;
  readonly debut: number;
  readonly fin: number;
  readonly texte?: string;
  /** Station et visée (repère de la Planche, m) et durée relative : le lecteur rejoue la progression du plan de vol. */
  readonly position: Vec3;
  readonly cible: Vec3;
  readonly duree: number;
  /** (PL1-221) Verticales droites ; absent = perspective ordinaire. */
  readonly verticales?: true;
  /** Nom du local (« local »), du niveau (« niveau ») ou de la scène (« scene », A16a) ; absent sinon ou s'il a disparu. */
  readonly nom?: string;
  /** « niveau » : altitude (m) au-dessus de laquelle le lecteur retire le bâtiment (toit et étages supérieurs). */
  readonly coupe?: number;
}

export interface EtiquetteScene {
  readonly local: Id;
  readonly numero: string;
  readonly nom: string;
  /** m² ; `null` = non évaluée. */
  readonly surface: number | null;
  readonly niveau: string | null;
}

/** Image d'une matière, prête à être écrite dans la scène. */
export interface ImageScene {
  readonly octets: Uint8Array;
  readonly type: TypeImageTexture;
  /** Couleur moyenne, linéaire : ce que la matière renvoie de lumière (X-357). */
  readonly moyenne?: readonly [number, number, number];
  readonly surface?: ImagesSurfaceScene;
}
/** (FAB-176) Images de rugosité et de relief d'une matière, au format glTF. */
export interface ImagesSurfaceScene {
  /** Creux ombrés dans le rouge, rugosité dans le vert, métal dans le bleu ; `rugosite`, `creux` et `metal` disent ce que l'image porte. */
  readonly rugositeEtCreux?: { readonly octets: Uint8Array; readonly type: TypeImageTexture; readonly rugosite: boolean; readonly creux: boolean; readonly metal?: boolean; readonly placement?: PlacementImage };
  /** Carte de normales, vert vers le haut (OpenGL). */
  readonly relief?: { readonly octets: Uint8Array; readonly type: TypeImageTexture; readonly placement?: PlacementImage };
}
/** Images d'une matière texturée : celle de chaque version (la même peut servir aux deux). */
export interface ImagesMatiere {
  readonly complete: ImageScene;
  readonly allegee: ImageScene;
}
/** Plus grand côté des images écrites (px) : version complète et version allégée ; jamais d'agrandissement. Une matière porte jusqu'à trois images. */
export const COTE_IMAGE_SCENE = { complete: 1024, allegee: 512 } as const;

/** Matières texturées portées par une face visible d'un objet posé : celles dont la scène demande l'image. */
export function matieresTextureesDeLaScene(m: Modele): Id[] {
  const toutes = new Set(Object.keys(m.annotations?.materiaux ?? {}).filter((id) => matiereTexturee(m, id)));
  if (!toutes.size) return [];
  const { json } = decomposerGlb(exporterGltf(m, "", toutes).octets);
  return ((json["materials"] ?? []) as Json[]).flatMap((x) => (x["extras"]?.["fadi"]?.["matiere"] as Id | undefined) ?? []);
}

export interface RapportScene {
  readonly objets: number;
  readonly cameras: number;
  readonly etiquettes: number;
  /** Matières dont l'image est écrite. */
  readonly textures: number;
  /** Matières texturées dont l'image manque : elles gardent leur couleur. */
  readonly texturesAbsentes: number;
  readonly trianglesComplete: number;
  readonly trianglesAllegee: number;
  /** Écart réel maximal de la version allégée (m) ; 0 si rien n'est réduit. */
  readonly ecartAllegee: number;
  /** Maillages gardés tels quels dans la version allégée (écart admis dépassé ou réduction impossible). */
  readonly maillagesGardes: number;
  readonly budgetAtteint: boolean;
  /** Objets et annotations laissés de côté par l'export (F15), comptés. */
  readonly omis: number;
  /** Faces dont la matière du verso est omise (seul le recto est écrit, comme l'export glTF). */
  readonly versoOmis: number;
  /** Objets dont une face n'a pas de triangulation exacte : écrits tels quels, déclarés. */
  readonly nonMesurables: number;
  /** Faces libres sans matière laissées sous un autre ouvrage du même plan : trop morcelées pour être découpées. */
  readonly doublesLaissees: number;
}

export interface ScenePresentation {
  readonly complete: GltfDecompose;
  readonly allegee: GltfDecompose;
  readonly rapport: RapportScene;
  /** Couleur moyenne de chaque matière texturée, par rang de matériau dans la scène (`ImageScene.moyenne`). */
  readonly moyennes: ReadonlyMap<number, readonly [number, number, number]>;
}

// ————————————————————————————————————————————————————————————— GLB

/** Décompose un .glb (en-tête, bloc JSON, bloc BIN). */
export function decomposerGlb(octets: Uint8Array): GltfDecompose {
  const dv = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  if (octets.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error("glb : en-tête absent");
  const jsonLong = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(octets.subarray(20, 20 + jsonLong))) as Json;
  let bin = new Uint8Array(0);
  const o = 20 + jsonLong;
  if (o + 8 <= octets.byteLength) {
    const binLong = dv.getUint32(o, true);
    // Copie, y compris d'un `Buffer` de Node : son `slice` rendrait une vue sur une mémoire partagée avec d'autres fichiers.
    bin = new Uint8Array(octets.subarray(o + 8, o + 8 + binLong));
  }
  return { json, bin };
}

/** Recompose un .glb : JSON complété d'espaces, BIN complété de zéros, alignés sur 4. */
export function glbDeScene(s: GltfDecompose): Uint8Array {
  const texte = new TextEncoder().encode(JSON.stringify(s.json));
  const jsonLong = Math.ceil(texte.byteLength / 4) * 4;
  const binLong = s.bin.byteLength > 0 ? Math.ceil(s.bin.byteLength / 4) * 4 : 0;
  const total = 12 + 8 + jsonLong + (binLong > 0 ? 8 + binLong : 0);
  const sortie = new Uint8Array(total);
  const dv = new DataView(sortie.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLong, true);
  dv.setUint32(16, 0x4e4f534a, true);
  sortie.set(texte, 20);
  sortie.fill(0x20, 20 + texte.byteLength, 20 + jsonLong);
  if (binLong > 0) {
    const o = 20 + jsonLong;
    dv.setUint32(o, binLong, true);
    dv.setUint32(o + 4, 0x004e4942, true);
    sortie.set(s.bin, o + 8);
  }
  return sortie;
}

// ————————————————————————————————————————————————————————————— Accesseurs

export type Tableau = Float32Array | Uint32Array;

/** Contenu de chaque accesseur (flottants ou entiers 32 bits, non entrelacés : la forme écrite par `exporterGltf`). */
export function lireAccesseurs(s: GltfDecompose): Tableau[] {
  const acc = (s.json["accessors"] ?? []) as Json[];
  const vues = (s.json["bufferViews"] ?? []) as Json[];
  return acc.map((a) => {
    const v = vues[a["bufferView"] as number]!;
    const composantes = a["type"] === "VEC3" ? 3 : a["type"] === "VEC2" ? 2 : a["type"] === "VEC4" ? 4 : 1;
    const n = (a["count"] as number) * composantes;
    const debut = s.bin.byteOffset + ((v["byteOffset"] as number | undefined) ?? 0) + ((a["byteOffset"] as number | undefined) ?? 0);
    const copie = s.bin.buffer.slice(debut, debut + n * 4);
    return a["componentType"] === 5125 ? new Uint32Array(copie) : new Float32Array(copie);
  });
}

/** Réécrit tampon, vues et accesseurs depuis les tableaux (une vue par accesseur, alignée sur 4). */
function ecrireAccesseurs(json: Json, tableaux: readonly Tableau[]): GltfDecompose {
  const acc = (json["accessors"] ?? []) as Json[];
  const vues: Json[] = [];
  const morceaux: Uint8Array[] = [];
  let longueur = 0;
  acc.forEach((a, i) => {
    const t = tableaux[i]!;
    const cible = (json["bufferViews"] as Json[])[a["bufferView"] as number]?.["target"];
    const octets = new Uint8Array(t.buffer, t.byteOffset, t.byteLength);
    vues.push({ buffer: 0, byteOffset: longueur, byteLength: octets.byteLength, ...(cible !== undefined ? { target: cible } : {}) });
    morceaux.push(octets);
    longueur += octets.byteLength;
    a["bufferView"] = vues.length - 1;
    delete a["byteOffset"];
    const composantes = a["type"] === "VEC3" ? 3 : a["type"] === "VEC2" ? 2 : a["type"] === "VEC4" ? 4 : 1;
    a["count"] = t.length / composantes;
    if (a["type"] === "VEC3" && a["min"] && t instanceof Float32Array) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < t.length; k += 3)
        for (let c = 0; c < 3; c++) {
          min[c] = Math.min(min[c]!, t[k + c]!);
          max[c] = Math.max(max[c]!, t[k + c]!);
        }
      a["min"] = min;
      a["max"] = max;
    }
  });
  const bin = new Uint8Array(longueur);
  let o = 0;
  for (const m of morceaux) {
    bin.set(m, o);
    o += m.byteLength;
  }
  if (acc.length) {
    json["bufferViews"] = vues;
    json["buffers"] = [{ byteLength: longueur }];
  }
  return { json, bin };
}

// ————————————————————————————————————————————————————————————— Caméras et étiquettes

/** Matrice (colonnes) d'une caméra glTF posée en `position` et visant `cible`, Z vers le haut (repère de la Planche). */
function matriceCamera(position: Vec3, cible: Vec3): number[] {
  const f0 = sub(cible, position);
  const lf = len(f0) || 1;
  const f = scale(f0, 1 / lf);
  const haut: Vec3 = Math.abs(dot(f, { x: 0, y: 0, z: 1 })) > 0.999 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  const r0 = cross(f, haut);
  const r = scale(r0, 1 / (len(r0) || 1));
  const u = cross(r, f);
  return [r.x, r.y, r.z, 0, u.x, u.y, u.z, 0, -f.x, -f.y, -f.z, 0, position.x, position.y, position.z, 1];
}

function ajouterCamerasEtEtiquettes(m: Modele, json: Json, tableaux: readonly Tableau[]): { plans: PlanScene[]; etiquettes: number; champDeVision: number | null; sols: { id: Id; x: number; y: number; z: number }[] } {
  const noeuds = (json["nodes"] ??= []) as Json[];
  const scene = (json["scenes"] as Json[])[0]!;
  const racine = noeuds[(scene["nodes"] as number[])[0]!]!;
  const enfants = ((racine["children"] as number[] | undefined) ?? []).slice();
  const cameras: Json[] = [];
  const plans: PlanScene[] = [];
  const p = planDeVolPresente(m);
  m = modeleCompte(m);
  if (p) {
    const plages = plagesDuPlan(p);
    const niveaux = niveauxTries(m).filter((n) => p.plans.some((x) => x.nature === "niveau" && x.ref === n.id));
    const surfaces = locauxTries(m).flatMap((l) => {
      const f = m.racine.faces[l.face], z = f && m.racine.sommets[f.exterieur[0]!]?.position.z;
      return f && z !== undefined ? [{ z, aire: aireFaceMonde(m.racine, f, IDENTITE) }] : [];
    });
    const surfaceDe = (n: { readonly altitude: number }) => surfaces.reduce((s, x) => (Math.abs(x.z - n.altitude) <= 0.1 ? s + x.aire : s), 0);
    const coupes = new Map(coupesDesEtages(json, tableaux, niveaux.map((n) => ({ altitude: n.altitude, hauteur: n.hauteur, surface: surfaceDe(n) }))).map((c, i) => [niveaux[i]!.id, c]));
    p.plans.forEach((x, i) => {
      cameras.push({ type: "perspective", perspective: { yfov: (p.champDeVision * Math.PI) / 180, znear: 0.05, zfar: 2000 } });
      noeuds.push({ name: `Plan ${i + 1}`, camera: cameras.length - 1, matrix: matriceCamera(x.position, x.cible), extras: { fadi: { plan: i } } });
      enfants.push(noeuds.length - 1);
      const local = x.nature === "local" && x.ref ? m.annotations?.locaux?.[x.ref] : undefined;
      const niveau = x.nature === "niveau" && x.ref ? niveauxTries(m).find((n) => n.id === x.ref) : undefined;
      const scene = x.nature === "scene" && x.ref ? m.annotations?.scenes?.[x.ref] : undefined;
      const nom = local?.nom ?? niveau?.nom ?? scene?.nom;
      plans.push({
        nature: x.nature,
        ...(x.ref ? { ref: x.ref } : {}),
        camera: noeuds.length - 1,
        debut: plages[i]!.debut,
        fin: plages[i]!.fin,
        ...(x.texte ? { texte: x.texte } : {}),
        position: x.position,
        cible: x.cible,
        duree: x.duree,
        ...(x.verticales ? { verticales: true as const } : {}),
        ...(nom ? { nom } : {}),
        ...(niveau ? { coupe: coupes.get(niveau.id) ?? niveau.altitude + niveau.hauteur } : {}),
      });
    });
  }
  let etiquettes = 0;
  const sols: { id: Id; x: number; y: number; z: number }[] = [];
  for (const l of locauxTries(m)) {
    const me = mesurerLocal(m, l);
    if (!me.centre) continue;
    const e: EtiquetteScene = { local: l.id, numero: l.numero, nom: l.nom, surface: me.surface, niveau: me.niveau?.nom ?? null };
    noeuds.push({ name: `${l.numero} ${l.nom}`.trim(), translation: [me.centre.x, me.centre.y, me.centre.z], extras: { fadi: { etiquette: e } } });
    enfants.push(noeuds.length - 1);
    sols.push({ id: l.id, x: me.centre.x, y: me.centre.y, z: me.centre.z });
    etiquettes++;
  }
  // Repère de l'ouverture (x le long du mur, z vers le haut) : le lecteur sait ce qui s'en voit.
  for (const { objet, point, axe } of objetsDeLaScene(m)) {
    noeuds.push({ name: objet.repere, matrix: [axe.x, axe.y, 0, 0, -axe.y, axe.x, 0, 0, 0, 0, 1, 0, point.x, point.y, point.z, 1], extras: { fadi: { objet: objet satisfies ObjetEtiquete } } });
    enfants.push(noeuds.length - 1);
  }
  if (cameras.length) json["cameras"] = cameras;
  if (enfants.length) racine["children"] = enfants;
  return { plans, etiquettes, champDeVision: p ? p.champDeVision : null, sols };
}

// ————————————————————————————————————————————————————————————— Version allégée

interface Reduction {
  readonly tableaux: Tableau[];
  readonly triangles: number;
  readonly ecart: number;
  readonly gardes: number;
}

/** Triangles portés par les nœuds (un maillage partagé compte à chaque pose). */
function trianglesPoses(json: Json, tableaux: readonly Tableau[]): number {
  const maillages = (json["meshes"] ?? []) as Json[];
  const parMaillage = maillages.map((mm) => (mm["primitives"] as Json[]).reduce((s, pr) => s + tableaux[pr["indices"] as number]!.length / 3, 0));
  return ((json["nodes"] ?? []) as Json[]).reduce((s, n) => s + (typeof n["mesh"] === "number" ? (parMaillage[n["mesh"] as number] ?? 0) : 0), 0);
}

/**
 * Plus grand agrandissement de chaque maillage dans la scène : échelles des nœuds composées le long de chaque pose
 * (norme maximale des colonnes de chaque matrice, borne supérieure). L'écart mesuré dans le repère du maillage est
 * multiplié par ce facteur avant d'être comparé à l'écart admis, qui est en mètres dans la scène.
 */
export function echellesMaillages(json: Json): number[] {
  const noeuds = (json["nodes"] ?? []) as Json[];
  const r = ((json["meshes"] ?? []) as Json[]).map(() => 0);
  const echelleNoeud = (n: Json): number => {
    const m = n["matrix"] as number[] | undefined;
    const e = m ? Math.max(Math.hypot(m[0]!, m[1]!, m[2]!), Math.hypot(m[4]!, m[5]!, m[6]!), Math.hypot(m[8]!, m[9]!, m[10]!)) : 1;
    const s = n["scale"] as number[] | undefined;
    return e * (s ? Math.max(...s.map(Math.abs)) : 1);
  };
  const parcourir = (i: number, facteur: number, chemin: Set<number>): void => {
    const n = noeuds[i];
    if (!n || chemin.has(i)) return;
    const f = facteur * echelleNoeud(n);
    if (typeof n["mesh"] === "number") r[n["mesh"] as number] = Math.max(r[n["mesh"] as number] ?? 0, f);
    chemin.add(i);
    for (const c of (n["children"] ?? []) as number[]) parcourir(c, f, chemin);
    chemin.delete(i);
  };
  for (const sc of (json["scenes"] ?? []) as Json[]) for (const i of (sc["nodes"] ?? []) as number[]) parcourir(i, 1, new Set());
  return r.map((e) => (e > 0 ? e : 1));
}

/**
 * Morceaux d'un maillage soudé (triangles reliés par un sommet) montrés lisses : une normale au moins s'y écarte de celle de
 * son triangle. Rend, par sommet, si son morceau est lisse. Des objets de même matière partagent un maillage : chacun est jugé
 * pour lui, un objet à facettes reste à facettes à côté d'un objet lisse.
 */
function sommetsLisses(P: readonly Vec3[], triangles: readonly (readonly [number, number, number])[], normales: Float32Array, indices: Uint32Array): readonly boolean[] {
  const parent = P.map((_, i) => i);
  const racine = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (const [a, b, c] of triangles) parent[racine(b)] = racine(a), parent[racine(c)] = racine(a);
  const lisses = new Set<number>();
  triangles.forEach(([a, b, c], t) => {
    const r = racine(a);
    if (lisses.has(r)) return;
    const n = cross(sub(P[b]!, P[a]!), sub(P[c]!, P[a]!)), l = len(n);
    if (l > 0 && [0, 1, 2].some((k) => {
      const i = 3 * indices[3 * t + k]!;
      return (n.x * normales[i]! + n.y * normales[i + 1]! + n.z * normales[i + 2]!) / l < 0.9999;
    })) lisses.add(r);
  });
  return P.map((_, i) => lisses.has(racine(i)));
}

function alleger(json: Json, tableaux: Tableau[], budget: number, ecartMax: number): Reduction {
  const total = trianglesPoses(json, tableaux);
  if (total <= budget) return { tableaux, triangles: total, ecart: 0, gardes: 0 };
  const part = budget / total;
  let ecart = 0;
  let gardes = 0;
  const sortie = tableaux.slice();
  const echelles = echellesMaillages(json);
  for (const [im, mm] of ((json["meshes"] ?? []) as Json[]).entries())
    for (const pr of mm["primitives"] as Json[]) {
      const ip = (pr["attributes"] as Json)["POSITION"] as number;
      const inn = (pr["attributes"] as Json)["NORMAL"] as number | undefined;
      const ii = pr["indices"] as number;
      const pos = tableaux[ip] as Float32Array;
      const ind = tableaux[ii] as Uint32Array;
      const n = ind.length / 3;
      // Une réduction change les sommets, donc la place du motif : la surface texturée est gardée telle quelle.
      if ((pr["attributes"] as Json)["TEXCOORD_0"] !== undefined) {
        gardes++;
        continue;
      }
      const cible = Math.max(1, Math.floor(n * part));
      if (cible >= n) continue;
      // Sommets soudés par position (l'export écrit des sommets par face, pour des normales nettes).
      const cle = new Map<string, number>();
      const positions: Vec3[] = [];
      const soude: number[] = [];
      for (let k = 0; k < pos.length / 3; k++) {
        const c = `${pos[3 * k]},${pos[3 * k + 1]},${pos[3 * k + 2]}`;
        let j = cle.get(c);
        if (j === undefined) {
          j = positions.length;
          cle.set(c, j);
          positions.push({ x: pos[3 * k]!, y: pos[3 * k + 1]!, z: pos[3 * k + 2]! });
        }
        soude.push(j);
      }
      const avant: [number, number, number][] = [];
      for (let t = 0; t < n; t++) avant.push([soude[ind[3 * t]!]!, soude[ind[3 * t + 1]!]!, soude[ind[3 * t + 2]!]!]);
      let apres: [number, number, number][];
      try {
        apres = reduireMaillageIndexe({ positions, triangles: avant }, cible, ANGLE_VIF).triangles;
      } catch {
        gardes++;
        continue;
      }
      if (apres.length >= n || apres.length === 0) {
        gardes++;
        continue;
      }
      // Écart dans la scène : l'écart local agrandi par la plus grande échelle des poses du maillage.
      const e = ecartMaillages(positions, avant, apres) * echelles[im]!;
      if (!(e <= ecartMax)) {
        gardes++;
        continue;
      }
      ecart = Math.max(ecart, e);
      // Sommets par face, comme l'export : normales nettes, sauf pour un morceau qui était lisse.
      const lisse = inn !== undefined ? sommetsLisses(positions, avant, tableaux[inn] as Float32Array, ind) : [];
      const lisses = lisse.includes(true) ? normalesParAngle(positions, apres, ANGLE_VIF) : null;
      const np = new Float32Array(apres.length * 9);
      const nn = new Float32Array(apres.length * 9);
      const ni = new Uint32Array(apres.length * 3);
      apres.forEach(([a, b, c], t) => {
        const A = positions[a]!;
        const B = positions[b]!;
        const C = positions[c]!;
        const no = cross(sub(B, A), sub(C, A));
        const l = len(no) || 1;
        [A, B, C].forEach((P, k) => {
          np.set([P.x, P.y, P.z], 9 * t + 3 * k);
          const n = (lisse[a] ? lisses?.[t]![k] : undefined) ?? { x: no.x / l, y: no.y / l, z: no.z / l };
          nn.set([n.x, n.y, n.z], 9 * t + 3 * k);
          ni[3 * t + k] = 3 * t + k;
        });
      });
      sortie[ip] = np;
      if (inn !== undefined) sortie[inn] = nn;
      sortie[ii] = ni;
    }
  return { tableaux: sortie, triangles: trianglesPoses(json, sortie), ecart, gardes };
}

// ————————————————————————————————————————————————————————————— Textures

export const TRANSFORMATION_TEXTURE = "KHR_texture_transform";

/** Pose les images des matières repérées par l'export ; à appeler sur le résultat de `ecrireAccesseurs`, dont les vues sont celles de la géométrie. */
function poserImages(s: GltfDecompose, images: ReadonlyMap<Id, ImageScene>): GltfDecompose {
  const vues = (s.json["bufferViews"] ??= []) as Json[];
  const sources: Json[] = [];
  const textures: Json[] = [];
  const parImage = new Map<Uint8Array, number>();
  const morceaux: { octets: Uint8Array; debut: number }[] = [];
  let longueur = Math.ceil(s.bin.byteLength / 4) * 4;
  const textureDe = (image: Pick<ImageScene, "octets" | "type">): number => {
    let i = parImage.get(image.octets);
    if (i === undefined) {
      vues.push({ buffer: 0, byteOffset: longueur, byteLength: image.octets.byteLength });
      morceaux.push({ octets: image.octets, debut: longueur });
      longueur = Math.ceil((longueur + image.octets.byteLength) / 4) * 4;
      sources.push({ bufferView: vues.length - 1, mimeType: image.type });
      textures.push({ sampler: 0, source: sources.length - 1 });
      parImage.set(image.octets, (i = textures.length - 1));
    }
    return i;
  };
  let transformees = false;
  /** (X-398) Une image importée peut se répéter à un autre pas que la couleur. */
  const placee = (image: Pick<ImageScene, "octets" | "type"> & { readonly placement?: PlacementImage }): Json => {
    const { placement: p } = image;
    if (p) transformees = true;
    return { index: textureDe(image), ...(p ? { extensions: { [TRANSFORMATION_TEXTURE]: { offset: p.decalage, scale: p.echelle } } } : {}) };
  };
  for (const mat of (s.json["materials"] ?? []) as Json[]) {
    const id = mat["extras"]?.["fadi"]?.["matiere"] as Id | undefined;
    if (id === undefined) continue;
    delete mat["extras"];
    const image = images.get(id)!, pbr = mat["pbrMetallicRoughness"] as Json, { rugositeEtCreux, relief } = image.surface ?? {};
    pbr["baseColorTexture"] = { index: textureDe(image) };
    if (rugositeEtCreux) {
      const { rugosite, creux, metal } = rugositeEtCreux, texture = placee(rugositeEtCreux);
      // L'image remplace la valeur.
      if (rugosite || metal) Object.assign(pbr, { ...(rugosite ? { roughnessFactor: 1 } : {}), ...(metal ? { metallicFactor: 1 } : {}), metallicRoughnessTexture: texture });
      if (creux) mat["occlusionTexture"] = texture;
    }
    if (relief) mat["normalTexture"] = placee(relief);
  }
  if (!sources.length) return s;
  if (transformees) s.json["extensionsUsed"] = [...((s.json["extensionsUsed"] as string[] | undefined) ?? []), TRANSFORMATION_TEXTURE];
  const bin = new Uint8Array(longueur);
  bin.set(s.bin);
  for (const x of morceaux) bin.set(x.octets, x.debut);
  // Motif répété, lissé et avec niveaux de détail.
  Object.assign(s.json, { images: sources, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], textures, buffers: [{ byteLength: longueur }] });
  return { json: s.json, bin };
}

// ————————————————————————————————————————————————————————————— Préparation

/**
 * Face sans matière : blanc mat, comme le recto de la Planche. Sans matériau, glTF impose un métal (metallicFactor 1)
 * qu'un rendu physique montre noir hors du soleil (faces opposées au soleil, intérieurs). L'export glTF général n'est pas
 * changé : relu par la Planche, il ne doit pas créer de matière.
 */
function materiauNeutre(json: Json): void {
  let indice: number | undefined;
  for (const mm of (json["meshes"] ?? []) as Json[])
    for (const pr of mm["primitives"] as Json[]) {
      if (pr["material"] !== undefined) continue;
      if (indice === undefined) {
        const mats = ((json["materials"] as Json[] | undefined) ?? []).slice();
        mats.push({ name: "Sans matière", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true });
        json["materials"] = mats;
        indice = mats.length - 1;
      }
      pr["material"] = indice;
    }
}

/**
 * Prépare la scène de présentation de la Planche : versions complète et allégée, avec caméras, étiquettes et plan de vol.
 * Rien n'est écrit dans le modèle. Même modèle et mêmes images, mêmes octets. `images` : par matière texturée.
 */
export function preparerScenePresentation(mBrut: Modele, o: { readonly nom?: string; readonly budget?: number; readonly ecartMax?: number; readonly images?: ReadonlyMap<Id, ImagesMatiere>;
  /** X-360 : abords montrés ; absent = la Planche telle quelle. */ readonly abords?: ChoixAbords;
  readonly calquesC2?: { readonly animation: AnimationCalquesC2; readonly occurrences: ReadonlyMap<Id, string> } } = {}): ScenePresentation {
  const m = o.abords ? modeleAvecAbords(mBrut, o.abords) : mBrut;
  const budget = o.budget ?? BUDGET_TRIANGLES_ALLEGEE;
  const ecartMax = o.ecartMax ?? ECART_ALLEGEE;
  const images = o.images ?? new Map<Id, ImagesMatiere>();
  const demandees = matieresTextureesDeLaScene(m);
  // Sans option, les calques animés viennent de la Planche ; sans calque déclaré, les octets ne changent pas.
  const declares = o.calquesC2 ?? calquesDuModele(m);
  const animation = lireAnimationCalquesC2(declares?.animation);
  const attaches = declares?.occurrences;
  const ids = new Set(animation?.calques.map(c=>c.id));
  // Une déclaration non résolue est ignorée entièrement, sans choisir de groupe par son nom.
  const pose = animation && attaches &&
    new Set(attaches.values()).size === ids.size &&
    [...attaches].every(([id,calque])=>ids.has(calque)&&!!m.racine.occurrences[id]&&!m.racine.occurrences[id]!.masquee)
    && animation.calques.every(c=>c.locaux.every(l=>!!m.annotations?.locaux?.[l])) ? animation : null;
  const e = exporterGltf(m, o.nom ?? "Planche", new Set(images.keys()), pose ? attaches : undefined);
  const base = decomposerGlb(e.octets);
  const lus = lireAccesseurs(base);
  ecarterObjetsSitues(base.json, lus);
  const { tableaux: uniques, laissees } = retirerSurfacesEnDouble(base.json, lus);
  const tableaux = fermerLesBords(base.json, avancerFacesPeintes(base.json, uniques).tableaux);
  materiauNeutre(base.json);
  const { plans, etiquettes, champDeVision, sols } = ajouterCamerasEtEtiquettes(m, base.json, tableaux);
  // L'étiquette d'un local suit le calque qui porte son sol, sauf rattachement déjà donné.
  const portes = pose ? locauxDesCalques(base.json, tableaux, sols) : new Map<Id, string>();
  const donnes = new Set(pose?.calques.flatMap((c) => c.locaux));
  const animes = pose && { ...pose, calques: pose.calques.map((c) => ({ ...c, locaux: [...c.locaux, ...[...portes].filter(([l, id]) => id === c.id && !donnes.has(l)).map(([l]) => l)].slice(0, LOCAUX_PAR_CALQUE_MAX) })) };
  // Relue par le serveur : la scène dit jusqu'où ses objets situés ont été reconnus.
  const extras = (version: "complete" | "allegee") => ({ fadi: { format: FORMAT_SCENE_PRESENTATION, version, nom: o.nom ?? "Planche", objetsSitues: MARQUE_SITUES, ...(champDeVision !== null ? { champDeVision } : {}), plans, ...(animes ? { animationCalquesC2: animes } : {}) } });
  const moyennes = new Map(((base.json["materials"] ?? []) as Json[]).flatMap((x, i) => {
    const c = images.get(x["extras"]?.["fadi"]?.["matiere"] as Id)?.allegee.moyenne;
    return c ? [[i, c] as const] : [];
  }));
  const jsonComplet = structuredClone(base.json);
  (jsonComplet["scenes"] as Json[])[0]!["extras"] = extras("complete");
  const complete = poserImages(ecrireAccesseurs(jsonComplet, tableaux), new Map([...images].map(([id, x]) => [id, x.complete])));
  const jsonAllege = structuredClone(base.json);
  (jsonAllege["scenes"] as Json[])[0]!["extras"] = extras("allegee");
  const r = alleger(jsonAllege, tableaux, budget, ecartMax);
  const allegee = poserImages(ecrireAccesseurs(jsonAllege, r.tableaux), new Map([...images].map(([id, x]) => [id, x.allegee])));
  const trianglesComplete = trianglesPoses(jsonComplet, tableaux);
  return {
    complete,
    allegee,
    moyennes,
    rapport: {
      objets: e.objets,
      cameras: plans.length,
      etiquettes,
      textures: demandees.filter((id) => images.has(id)).length,
      texturesAbsentes: demandees.filter((id) => !images.has(id)).length,
      trianglesComplete,
      trianglesAllegee: r.triangles,
      ecartAllegee: r.ecart,
      maillagesGardes: r.gardes,
      budgetAtteint: r.triangles <= budget,
      omis: e.omis.aretesLibres + e.omis.annotations,
      versoOmis: e.versoOmis,
      nonMesurables: e.nonMesurables,
      doublesLaissees: laissees,
    },
  };
}
