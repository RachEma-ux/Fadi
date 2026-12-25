/**
 * Lumière des pièces dans le fichier de la présentation (X-357). glTF ne connaît pas les cartes de lumière : l'image et ses
 * réglages sont rangés dans les extras de la scène (`fadi.lumiere`), les coordonnées dans `TEXCOORD_1`. Un logiciel qui
 * l'ignore, Blender compris, lit la scène comme avant. Le lecteur ne l'emploie que si son éclairage est celui du calcul
 * (`cle`) : un autre ciel ou un autre soleil rend l'éclairage ordinaire, jamais une lumière fausse.
 */
import { type EclairageLecteur, directionSoleilLecteur, eclairageLecteur } from "./lecteur-presentation.js";
import type { CarteLumiere, ReglagesLumiere, SurfaceLumiere } from "./lumiere-scene.js";
import { type GltfDecompose, type ImageScene, type PlanScene, type ScenePresentation, type Tableau, lireAccesseurs } from "./scene-presentation.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type V3 = readonly [number, number, number];

/**
 * Codage de l'image. Rouge : logarithme de la luminance, par vingtièmes de diaphragme (3,5 %), pour garder le détail des
 * pièces sombres ; vert et bleu : teinte (rouge et bleu rapportés à la luminance), par vingt-quatrièmes. Le PNG en est deux fois plus
 * léger que trois couleurs, sans perte ni débord d'une surface sur sa voisine, au contraire d'un JPEG.
 */
const LOG_MIN = -10;
const PAR_DIAPHRAGME = 20;
const PAR_TEINTE = 24;
const POIDS: V3 = [0.2126, 0.7152, 0.0722];
/** Coordonnées au seizième de case, sur 16 bits. */
const PAR_CASE = 16;

export interface LumiereScene {
  readonly cle: string;
  /** Rang de l'image dans `images`. */
  readonly image: number;
  readonly largeur: number;
  readonly hauteur: number;
  /** Exposition de chaque plan. */
  readonly expositions: readonly number[];
}

const lineaire = (hex: number, k: number): V3 =>
  [16, 8, 0].map((d) => {
    const c = ((hex >> d) & 255) / 255;
    return k * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }) as unknown as V3;

/** Réglages d'éclairage du calcul, et la clé qui les nomme. */
export interface EclairageCalcul {
  readonly cle: string;
  readonly ciel: ReglagesLumiere["ciel"];
  readonly soleil: ReglagesLumiere["soleil"];
}

/**
 * Éclairage du lecteur, tel que le calcul le prend. `vers` : direction du soleil dans le repère de la scène, celle que pose
 * le lecteur. `null` la nuit et au crépuscule : les lampes des locaux, posées par le lecteur, n'y sont pas calculées.
 */
export function eclairageDuCalcul(ecl: EclairageLecteur, vers: V3): EclairageCalcul | null {
  if (ecl.lampes.max > 0) return null;
  const l = Math.hypot(...vers) || 1;
  const d = vers.map((x) => Math.round((x / l) * 1000) / 1000) as unknown as V3;
  return {
    cle: [ecl.moment, ecl.hemisphere.ciel, ecl.hemisphere.sol, ecl.hemisphere.intensite, ecl.soleil.couleur, ecl.soleil.intensite, ...d].join(" "),
    ciel: { haut: lineaire(ecl.hemisphere.ciel, ecl.hemisphere.intensite), bas: lineaire(ecl.hemisphere.sol, ecl.hemisphere.intensite) },
    soleil: { vers: d, eclairement: lineaire(ecl.soleil.couleur, ecl.soleil.intensite) },
  };
}

/** Éclairage du calcul pour une présentation : son ambiance et le soleil de la vue (repère de la Planche). */
export const eclairageDePresentation = (environnement: boolean, soleil: { readonly x: number; readonly y: number; readonly z: number } | null): EclairageCalcul | null =>
  eclairageDuCalcul(eclairageLecteur(environnement, soleil), directionSoleilLecteur(environnement, soleil));

/**
 * Éclairage de la copie montrée sans la position du terrain : un ciel uniforme, sans soleil. Le même pour tous les projets,
 * et le même dans toutes les directions du plan : il ne dit rien du lieu, de la date ni du nord.
 */
export const CLE_CIEL_UNIFORME = "ciel-uniforme";
export const CIEL_UNIFORME: EclairageCalcul = { cle: CLE_CIEL_UNIFORME, ciel: { haut: [1.7, 1.7, 1.7], bas: [0.35, 0.35, 0.35] }, soleil: null };

/**
 * À qui sert une lumière. `copie` : celle que gardera la copie sans position ; les objets lus d'une source géographique n'y
 * sont pas, ils n'y font donc ni ombre ni place dans la carte.
 */
export type DestinationLumiere = "auteur" | "copie";
const PLACES = { auteur: { champ: "lumiere", coordonnees: "TEXCOORD_1" }, copie: { champ: "lumiereSansPosition", coordonnees: "TEXCOORD_2" } } as const;
const concerne = (d: DestinationLumiere, situe: boolean): boolean => d === "auteur" || !situe;

const IDENTITE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function matriceDe(n: Json): readonly number[] {
  if (n["matrix"]) return n["matrix"] as number[];
  const t = n["translation"] as number[] | undefined;
  return t ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0]!, t[1]!, t[2]!, 1] : IDENTITE;
}

/** Nœuds qui posent un maillage, dans l'ordre de la scène, avec leur matrice. */
function posesDe(json: Json): { readonly noeud: number; readonly matrice: readonly number[]; /** Lu d'une source géographique, ou posé dessous. */ readonly situe: boolean }[] {
  const noeuds = (json["nodes"] ?? []) as Json[], r: { noeud: number; matrice: readonly number[]; situe: boolean }[] = [];
  const visiter = (i: number, m: readonly number[], dessus: boolean) => {
    const n = noeuds[i]!, b = matriceDe(n);
    const w = Array.from({ length: 16 }, (_, k) => [0, 1, 2, 3].reduce((s, e) => s + m[4 * e + (k % 4)]! * b[4 * (k >> 2) + e]!, 0));
    const situe = dessus || n["extras"]?.["situe"] === true;
    if (typeof n["mesh"] === "number") r.push({ noeud: i, matrice: w, situe });
    for (const c of (n["children"] ?? []) as number[]) visiter(c, w, situe);
  };
  for (const c of (json["scenes"]?.[0]?.["nodes"] ?? []) as number[]) visiter(c, IDENTITE, false);
  return r;
}

/** Surfaces de la scène, une par primitive posée, dans le repère de la scène. */
export function surfacesDeLumiere(s: GltfDecompose, moyennes: ScenePresentation["moyennes"], destination: DestinationLumiere = "auteur"): SurfaceLumiere[] {
  const tableaux = lireAccesseurs(s), matieres = (s.json["materials"] ?? []) as Json[];
  return posesDe(s.json).filter((x) => concerne(destination, x.situe)).flatMap(({ noeud, matrice: m, situe }) =>
    ((s.json["meshes"] as Json[])[(s.json["nodes"] as Json[])[noeud]!["mesh"] as number]!["primitives"] as Json[]).map((pr) => {
      const p = tableaux[pr["attributes"]["POSITION"] as number]!, positions = new Float64Array(p.length);
      for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) positions[i + k] = m[k]! * p[i]! + m[4 + k]! * p[i + 1]! + m[8 + k]! * p[i + 2]! + m[12 + k]!;
      const f = (matieres[pr["material"] as number]?.["pbrMetallicRoughness"]?.["baseColorFactor"] ?? [1, 1, 1, 1]) as number[];
      return { positions, indices: tableaux[pr["indices"] as number]!, couleur: moyennes.get(pr["material"] as number) ?? ([f[0]!, f[1]!, f[2]!] as const), opacite: f[3] ?? 1, ...(situe ? { alentours: true } : {}) };
    }),
  );
}

/** Vues du plan de vol, dans le repère de la scène. */
export function vuesDeLumiere(s: GltfDecompose): NonNullable<ReglagesLumiere["vues"]> {
  const f = s.json["scenes"]?.[0]?.["extras"]?.["fadi"] as Json | undefined;
  const v = (p: PlanScene["position"]): V3 => [p.x, p.z, -p.y];
  return ((f?.["plans"] ?? []) as PlanScene[]).map((p) => ({ position: v(p.position), cible: v(p.cible), champ: (f?.["champDeVision"] as number | undefined) ?? 50 }));
}

/** Pixels (RVBA) de la carte. Le soleil direct n'y est pas : le lecteur en dessine l'ombre, au contour net. */
export function pixelsDeLumiere(c: CarteLumiere): Uint8ClampedArray<ArrayBuffer> {
  const r = new Uint8ClampedArray(4 * c.largeur * c.hauteur);
  for (let i = 0; i < c.largeur * c.hauteur; i++) {
    r[4 * i + 3] = 255;
    const v = [0, 1, 2].map((k) => Math.max(0, c.valeurs[3 * i + k]!));
    const y = v[0]! * POIDS[0] + v[1]! * POIDS[1] + v[2]! * POIDS[2];
    if (!(y > 2 ** LOG_MIN)) continue;
    r[4 * i] = 1 + PAR_DIAPHRAGME * (Math.log2(y) - LOG_MIN);
    r[4 * i + 1] = 128 + PAR_TEINTE * Math.log2(Math.max(1e-6, v[0]! / y));
    r[4 * i + 2] = 128 + PAR_TEINTE * Math.log2(Math.max(1e-6, v[2]! / y));
  }
  return r;
}

/** Éclairement (RVB linéaire) d'un pixel lu. */
export function eclairementDuPixel(p: readonly number[] | Uint8ClampedArray, i: number): V3 {
  if (!p[i]) return [0, 0, 0];
  const y = 2 ** (LOG_MIN + (p[i]! - 1) / PAR_DIAPHRAGME);
  const r = y * 2 ** ((p[i + 1]! - 128) / PAR_TEINTE), b = y * 2 ** ((p[i + 2]! - 128) / PAR_TEINTE);
  return [r, Math.max(0, (y - r * POIDS[0] - b * POIDS[2]) / POIDS[1]), b];
}
/** Échelle des coordonnées lues (0 à 1 sur 16 bits) vers celles de l'image. */
export const echelleDeLumiere = (l: Pick<LumiereScene, "largeur" | "hauteur">): readonly [number, number] => [65535 / PAR_CASE / l.largeur, 65535 / PAR_CASE / l.hauteur];

/** Écrit la lumière dans une scène : l'image, les coordonnées de chaque primitive posée, les expositions. */
export function poserLumiere(s: GltfDecompose, c: CarteLumiere, image: ImageScene, cle: string, destination: DestinationLumiere = "auteur"): GltfDecompose {
  const json = structuredClone(s.json) as Json;
  const source = lireAccesseurs(s), anciens = s.json["accessors"] as Json[], vuesSource = (s.json["bufferViews"] ?? []) as Json[];
  const accesseurs: Json[] = [], vues: Json[] = [], morceaux: { readonly octets: Uint8Array; readonly debut: number }[] = [];
  let longueur = 0;
  const vue = (octets: Uint8Array, cible?: number): number => {
    vues.push({ buffer: 0, byteOffset: longueur, byteLength: octets.byteLength, ...(cible !== undefined ? { target: cible } : {}) });
    morceaux.push({ octets, debut: longueur });
    longueur = Math.ceil((longueur + octets.byteLength) / 4) * 4;
    return vues.length - 1;
  };
  const ecrire = (modele: Json, t: Tableau | Uint16Array, composantes: number): number => {
    accesseurs.push({ ...modele, bufferView: vue(new Uint8Array(t.buffer, t.byteOffset, t.byteLength), modele["target"] as number | undefined), count: t.length / composantes });
    delete accesseurs[accesseurs.length - 1]!["target"];
    return accesseurs.length - 1;
  };
  const repris = new Map<number, number>();
  const cibleDe = (i: number) => vuesSource[anciens[i]!["bufferView"] as number]?.["target"] as number | undefined;
  const composantesDe = (i: number) => (anciens[i]!["type"] === "VEC3" ? 3 : anciens[i]!["type"] === "VEC2" ? 2 : anciens[i]!["type"] === "VEC4" ? 4 : 1);
  const modele = (i: number): Json => {
    const { byteOffset: _o, bufferView: _v, ...reste } = anciens[i]!;
    return { ...reste, target: cibleDe(i) };
  };
  const reprendre = (i: number): number => {
    let k = repris.get(i);
    if (k === undefined) repris.set(i, (k = ecrire(modele(i), source[i]!, composantesDe(i))));
    return k;
  };
  let rang = 0;
  const maillages: Json[] = [];
  for (const { noeud, situe } of posesDe(s.json)) {
    const n = (json["nodes"] as Json[])[noeud]!, m = (s.json["meshes"] as Json[])[n["mesh"] as number]!;
    const primitives = (m["primitives"] as Json[]).map((pr) => {
      const attributs = pr["attributes"] as Record<string, number>;
      if (!concerne(destination, situe)) return { ...pr, attributes: Object.fromEntries(Object.entries(attributs).map(([nom, i]) => [nom, reprendre(i)])), indices: reprendre(pr["indices"] as number) };
      const p = c.pieces[rang++]!;
      // Sans couture ajoutée, les sommets d'origine servent tels quels ; un maillage posé plusieurs fois ne se répète pas.
      const nb = anciens[attributs["POSITION"]!]!["count"] as number;
      const uv = new Uint16Array(2 * (p.origine.length === nb ? nb : p.origine.length));
      const entier = p.origine.length === nb && new Set(p.origine).size === nb;
      p.origine.forEach((i, k) => {
        const q = entier ? i : k;
        uv[2 * q] = Math.round(p.uv[2 * k]! * PAR_CASE);
        uv[2 * q + 1] = Math.round(p.uv[2 * k + 1]! * PAR_CASE);
      });
      const attributes: Json = {};
      for (const [nom, i] of Object.entries(attributs)) {
        if (entier) {
          attributes[nom] = reprendre(i);
          continue;
        }
        const k = composantesDe(i), t = source[i]!, r = new (t.constructor as new (n: number) => Tableau)(p.origine.length * k);
        p.origine.forEach((q, z) => {
          for (let e = 0; e < k; e++) r[k * z + e] = t[k * q + e]!;
        });
        attributes[nom] = ecrire(modele(i), r, k);
      }
      attributes[PLACES[destination].coordonnees] = ecrire({ componentType: 5123, normalized: true, type: "VEC2", target: 34962 }, uv, 2);
      const indices = pr["indices"] as number;
      return { ...pr, attributes, indices: entier ? reprendre(indices) : ecrire(modele(indices), p.indices, 1) };
    });
    maillages.push({ ...m, primitives });
    n["mesh"] = maillages.length - 1;
  }
  const images: Json[] = ((s.json["images"] ?? []) as Json[]).map((x) => {
    const v = vuesSource[x["bufferView"] as number]!, debut = (v["byteOffset"] as number | undefined) ?? 0;
    return { ...x, bufferView: vue(s.bin.subarray(debut, debut + (v["byteLength"] as number))) };
  });
  images.push({ bufferView: vue(image.octets), mimeType: image.type });
  const bin = new Uint8Array(longueur);
  for (const x of morceaux) bin.set(x.octets, x.debut);
  Object.assign(json, { accessors: accesseurs, bufferViews: vues, meshes: maillages, images, buffers: [{ byteLength: longueur }] });
  const lumiere: LumiereScene = { cle, image: images.length - 1, largeur: c.largeur, hauteur: c.hauteur, expositions: c.expositions.map((x) => Math.round(x * 100) / 100) };
  json["scenes"][0]["extras"]["fadi"][PLACES[destination].champ] = lumiere;
  return { json, bin };
}

/** Lumière d'une scène lue, avec les octets de son image ; `null` si elle n'en porte pas de lisible. */
export function lumiereDeLaScene(s: GltfDecompose): { readonly lumiere: LumiereScene; readonly image: Uint8Array; readonly type: string } | null {
  const l = s.json["scenes"]?.[0]?.["extras"]?.["fadi"]?.["lumiere"] as LumiereScene | undefined;
  const im = l && ((s.json["images"] ?? []) as Json[])[l.image], v = im && (s.json["bufferViews"] as Json[])[im["bufferView"] as number];
  if (!l || !v || typeof l.cle !== "string" || !(l.largeur > 0) || !(l.hauteur > 0) || !Array.isArray(l.expositions)) return null;
  const debut = (v["byteOffset"] as number | undefined) ?? 0;
  return { lumiere: l, image: s.bin.slice(debut, debut + (v["byteLength"] as number)), type: im["mimeType"] as string };
}

/** Exposition à la progression entre deux plans, en proportion du chemin : l'œil s'habitue en marchant. */
export function expositionEntre(expositions: readonly number[], i: number, part: number): number {
  const a = expositions[i] ?? 1, b = expositions[i + 1] ?? a;
  return a * (b / a) ** Math.min(1, Math.max(0, part));
}
