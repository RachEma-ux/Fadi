/**
 * Images portées par les matières d'un fichier glTF (X-398) : couleur, relief, rugosité, métal, creux ombrés, avec leur
 * placement. Pur : seules les références et les nombres du fichier sont lus ; les pixels le sont par le navigateur.
 *
 * Une valeur que le fichier ne déclare pas reste « non évaluée » ; quand il déclare l'une des deux valeurs rugosité et
 * métal, l'autre, omise, vaut 1 : c'est la règle du format, et les logiciels omettent cette valeur. Le placement (`KHR_texture_transform`) de la première
 * image de la matière est porté par les sommets ; une autre image peut s'y répéter à un autre pas (décalage, échelle). Une
 * image qui demande davantage (autre jeu de coordonnées, rotation propre) n'est pas lue, et c'est dit.
 */
import { estPlacementImage, type PlacementImage } from "./surface-matiere.js";

type Json = Record<string, unknown>;
const objet = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const liste = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const fini = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** Image du fichier (rang dans `images`) ; `placement` : absent = celui des sommets. */
interface ImageLue {
  readonly image: number;
  readonly placement?: PlacementImage;
}
export interface ImagesMatiereLue {
  /** `facteur` : couleur linéaire qui multiplie l'image. */
  readonly couleur?: ImageLue & { readonly facteur: readonly [number, number, number] };
  readonly rugosite?: ImageLue & { readonly facteur: number };
  readonly metal?: ImageLue & { readonly facteur: number };
  /** Relief au sens OpenGL ; `echelle` multiplie sa pente. */
  readonly relief?: ImageLue & { readonly echelle: number };
  readonly creux?: ImageLue & { readonly force: number };
}
export type OmisImage = "images-autres" | "images-placement" | "images-repetition" | "images-format" | "effets-matiere";

/** Affine 2 × 3 du plan (u, v), v vers le bas. */
type Affine = readonly [number, number, number, number, number, number];
export interface MatiereGltf {
  readonly images: ImagesMatiereLue;
  readonly rugosite?: number;
  readonly metal?: number;
  /** Jeu de coordonnées des sommets (`TEXCOORD_n`) et sa transformation ; absents sans image. */
  readonly uv?: { readonly jeu: number; readonly affine: Affine };
  /** Une image ne se répète pas hors de son cadre, ou s'y répète en miroir. */
  readonly sansRepetition: boolean;
  readonly omis: readonly OmisImage[];
}

const TRANSFORMATION = "KHR_texture_transform";
const NEUTRE: Affine = [1, 0, 0, 0, 1, 0];
export const appliquerUv = (a: Affine, u: number, v: number): [number, number] => [a[0] * u + a[1] * v + a[2], a[3] * u + a[4] * v + a[5]];

function placementLu(info: Json): { readonly jeu: number; readonly affine: Affine } {
  const x = objet(info["extensions"])[TRANSFORMATION];
  const jeu = fini(info["texCoord"], 0);
  if (x === undefined) return { jeu, affine: NEUTRE };
  const t = objet(x), d = liste(t["offset"]), e = liste(t["scale"]), r = fini(t["rotation"], 0);
  const [c, s, su, sv] = [Math.cos(r), Math.sin(r), fini(e[0], 1), fini(e[1], 1)];
  return { jeu: fini(t["texCoord"], jeu), affine: [c * su, s * sv, fini(d[0], 0), -s * su, c * sv, fini(d[1], 0)] };
}

/** Placement de `a` relatif à `base`, s'il n'est qu'un décalage et une échelle ; `undefined` s'il est le même, `null` sinon. */
function relatif(a: Affine, base: Affine): PlacementImage | undefined | null {
  const det = base[0] * base[4] - base[1] * base[3];
  if (Math.abs(det) < 1e-12) return null;
  const r = [(a[0] * base[4] - a[1] * base[3]) / det, (a[1] * base[0] - a[0] * base[1]) / det, (a[3] * base[4] - a[4] * base[3]) / det, (a[4] * base[0] - a[3] * base[1]) / det] as const;
  if (Math.abs(r[1]) > 1e-4 || Math.abs(r[2]) > 1e-4) return null;
  const net = (x: number) => Number(x.toFixed(6)) + 0;
  const p: PlacementImage = { decalage: [net(a[2] - r[0] * base[2]), net(a[5] - r[3] * base[5])], echelle: [net(r[0]), net(r[3])] };
  if (p.echelle.every((x) => x === 1) && p.decalage.every((x) => x === 0)) return undefined;
  return estPlacementImage(p) ? p : null;
}

/** Ce que Fadi lit de la matière `m` d'un document glTF. */
export function lireMatiereGltf(g: Json, m: Json): MatiereGltf {
  const pbr = objet(m["pbrMetallicRoughness"]);
  const omis = new Set<OmisImage>();
  let uv: { readonly jeu: number; readonly affine: Affine } | undefined;
  let sansRepetition = false;
  const lire = (v: unknown): ImageLue | null => {
    if (v === undefined) return null;
    const info = objet(v), texture = objet(liste(g["textures"])[fini(info["index"], -1)]);
    const image = texture["source"];
    if (typeof image !== "number") return omis.add("images-format"), null;
    const p = placementLu(info);
    uv ??= p;
    const placement = p.jeu === uv.jeu ? relatif(p.affine, uv.affine) : null;
    if (placement === null) return omis.add("images-placement"), null;
    const s = objet(liste(g["samplers"])[fini(texture["sampler"], -1)]);
    if (["wrapS", "wrapT"].some((k) => fini(s[k], 10497) !== 10497)) sansRepetition = true;
    return { image, ...(placement ? { placement } : {}) };
  };
  // Un fichier écrit par Fadi dit lesquelles de ses valeurs n'étaient pas déclarées.
  const nonEvalue = liste(objet(objet(m["extras"])["fadi"])["nonEvalue"]);
  const rgb = liste(pbr["baseColorFactor"]);
  const couleur = lire(pbr["baseColorTexture"]);
  const rm = lire(pbr["metallicRoughnessTexture"]);
  const relief = lire(m["normalTexture"]);
  const creuxLu = lire(m["occlusionTexture"]);
  // Rugosité, métal et creux partent dans une même image : ils se répètent au même pas.
  const memePas = !rm || JSON.stringify(rm.placement) === JSON.stringify(creuxLu?.placement);
  if (creuxLu && !memePas) omis.add("images-placement");
  const creux = memePas ? creuxLu : null;
  const facteur = (k: string, cle: string): number | undefined => (nonEvalue.includes(cle) || (pbr["roughnessFactor"] === undefined && pbr["metallicFactor"] === undefined) ? undefined : Math.min(1, Math.max(0, fini(pbr[k], 1))));
  const fr = facteur("roughnessFactor", "rugosite"), fm = facteur("metallicFactor", "metal");
  const echelle = fini(objet(m["normalTexture"])["scale"], 1), force = Math.min(1, Math.max(0, fini(objet(m["occlusionTexture"])["strength"], 1)));
  if (m["emissiveTexture"] !== undefined) omis.add("images-autres");
  const autres = Object.keys(objet(m["extensions"]));
  if (autres.length || (m["alphaMode"] ?? "OPAQUE") !== "OPAQUE" || liste(m["emissiveFactor"]).some((x) => fini(x, 0) > 0)) omis.add("effets-matiere");
  return {
    images: {
      ...(couleur ? { couleur: { ...couleur, facteur: [fini(rgb[0], 1), fini(rgb[1], 1), fini(rgb[2], 1)] as const } } : {}),
      ...(rm && fr !== 0 ? { rugosite: { ...rm, facteur: fr ?? 1 } } : {}),
      ...(rm && fm !== 0 ? { metal: { ...rm, facteur: fm ?? 1 } } : {}),
      ...(relief && echelle !== 0 ? { relief: { ...relief, echelle } } : {}),
      ...(creux && force > 0 ? { creux: { ...creux, force } } : {}),
    },
    ...((!rm || fr === 0) && fr !== undefined ? { rugosite: fr } : {}),
    ...((!rm || fm === 0) && fm !== undefined ? { metal: fm } : {}),
    ...(uv ? { uv } : {}),
    sansRepetition,
    omis: [...omis],
  };
}

/** Attribut des sommets qui place les images de la primitive `p` ; `null` sans image ou sans cet attribut. */
export function attributUv(g: Json, p: Json): string | null {
  const m = liste(g["materials"])[fini(p["material"], -1)];
  const uv = m === undefined ? undefined : lireMatiereGltf(g, objet(m)).uv;
  const nom = uv && `TEXCOORD_${uv.jeu}`;
  return nom && objet(p["attributes"])[nom] !== undefined ? nom : null;
}

/** Rangs des images employées par une matière lue, sans doublon. */
export const imagesEmployees = (x: ImagesMatiereLue | undefined): number[] => [...new Set(Object.values(x ?? {}).map((i: ImageLue) => i.image))];
