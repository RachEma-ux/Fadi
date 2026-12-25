/**
 * Copie d'une présentation publiée, montrée aux membres d'un projet : le bâtiment et son plan de vol, sans aucune position.
 * Même règle que `copieSansPosition`, appliquée à la scène figée (.glb) et relue à chaque lecture : la publication rangée
 * n'est pas modifiée.
 *
 * Une scène 3D ne dit pas d'elle-même lesquels de ses objets viennent d'une source géographique. L'export les marque
 * (`extras.situe`) et la scène dit qu'elle l'a fait (`extras.fadi.objetsSitues`). Une présentation publiée avant cette
 * marque n'est donc pas montrable : son auteur la publie de nouveau.
 *
 * L'image d'une matière est réduite à ses pixels : ses métadonnées (un appareil photo y écrit la position) partent toutes.
 * Un son est réduit à son flux audio : ses étiquettes ne sont pas lues, elles partent toutes.
 *
 * Limite de confiance : la marque des objets situés et les bornes de chaque maillage sont écrites par le navigateur de
 * l'auteur à la publication. Le serveur ne décode pas la géométrie compressée pour les recalculer.
 *
 * La copie est recomposée de ce qui est permis : les nœuds gardés et la géométrie qu'ils posent, rien d'autre du fichier.
 * Les octets d'un objet retiré n'y sont plus. Les noms techniques, que le lecteur n'affiche pas, sont laissés, ainsi que
 * la direction du soleil, calculée depuis l'Emplacement (le lecteur montre alors un ciel neutre).
 */
import { type CopieRefusee, ELOIGNEMENT_MAX, enBase64, enDegres, masquer, octetsImageSansMetadonnees, type ObjetSitue, texteSitue, tropImbrique } from "./copie-sans-position.js";
import { type SonPlan, TAILLE_SON_MAX } from "./presentation.js";
import { sonSansMetadonnees } from "./son-sans-metadonnees.js";
import { decoderBase64 } from "./formats-3d.js";
import type { PublicationPresentation } from "./publication-presentation.js";
import { decomposerGlb, FORMAT_SCENE_PRESENTATION, glbDeScene, type GltfDecompose } from "./scene-presentation.js";

export interface PresentationLue {
  readonly nom: string;
  readonly scenes: { readonly complete: Uint8Array; readonly allegee: Uint8Array };
  readonly ambiance: PublicationPresentation["ambiance"];
  readonly sons: PublicationPresentation["sons"];
}
export type PresentationSansPosition = ({ readonly ok: true; /** Noms des sons laissés de côté, pour l'auteur seulement. */ readonly sonsRetires: readonly string[] } & PresentationLue) | CopieRefusee;

type Json = Record<string, unknown>;
const objet = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const liste = (v: unknown): Json[] => (Array.isArray(v) ? v.map(objet) : []);
const nombres = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : []);
const simple = (v: unknown) => v === null || typeof v !== "object";
/** Champs permis dont la valeur est simple, une liste simple ou un objet de valeurs simples (un point) ; sinon la scène est refusée. */
function garder(x: Json, champs: readonly string[]): Json {
  for (const k of champs) if (!simple(x[k]) && !Object.values(x[k] as object).every(simple)) throw new SceneRefusee();
  return Object.fromEntries(champs.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
}

/** Bornes d'une scène lue par le serveur : au-delà, elle est refusée. Une scène de Fadi en reste très loin. */
const PROFONDEUR_MAX = 200, MESURES_MAX = 2_000_000;
/** Scène que Fadi n'écrit pas : la lecture s'arrête là. */
class SceneRefusee extends Error {}
const MESHOPT = "EXT_meshopt_compression";
const aligne = (n: number) => Math.ceil(n / 4) * 4;
const loin = (v: readonly number[]) => v.some((x) => !Number.isFinite(x) || Math.abs(x) > ELOIGNEMENT_MAX);

/** Matrice glTF (colonnes) d'un nœud ; les scènes de Fadi ne posent que `matrix` ou `translation`. */
function matriceDe(n: Json): number[] {
  const m = nombres(n["matrix"]);
  if (m.length === 16) return m;
  const [x = 0, y = 0, z = 0] = nombres(n["translation"]);
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}
const composer = (a: readonly number[], b: readonly number[]) =>
  Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)]! * b[Math.floor(i / 4) * 4 + k]!, 0));

type SceneFiltree = { readonly ok: true; readonly scene: GltfDecompose; readonly objets: ObjetSitue[] } | CopieRefusee;

function filtrerScene(octets: Uint8Array): SceneFiltree {
  const illisible: CopieRefusee = { ok: false, motif: "illisible" };
  let source: GltfDecompose;
  try {
    source = decomposerGlb(octets);
  } catch {
    return illisible;
  }
  const j = source.json as Json;
  const scene = liste(j["scenes"])[0] ?? {};
  const fadi = objet(objet(scene["extras"])["fadi"]);
  if (fadi["format"] !== FORMAT_SCENE_PRESENTATION) return illisible;
  if (fadi["objetsSitues"] !== true) return { ok: false, motif: "a-republier" };
  if ([...nombresOuTextes(j["extensionsUsed"]), ...nombresOuTextes(j["extensionsRequired"])].some((x) => x !== MESHOPT)) return illisible;

  const noeudsSource = liste(j["nodes"]), maillagesSource = liste(j["meshes"]), accesseursSource = liste(j["accessors"]), vuesSource = liste(j["bufferViews"]), matieresSource = liste(j["materials"]);
  const noeuds: Json[] = [], maillages: Json[] = [], accesseurs: Json[] = [], vues: Json[] = [], morceaux: { octets: Uint8Array; debut: number }[] = [];
  const noeudGarde = new Map<number, number>(), maillageGarde = new Map<number, number>(), accesseurGarde = new Map<number, number>();
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const objets: ObjetSitue[] = [];
  let longueur = 0, repli = 0, mesures = 0, eloigne = false, lisible = true;

  const accesseur = (i: number): number => {
    const deja = accesseurGarde.get(i);
    if (deja !== undefined) return deja;
    const a = accesseursSource[i], v = a && vuesSource[a["bufferView"] as number];
    const code = v && objet(objet(v["extensions"])[MESHOPT]);
    const lu = code && "byteOffset" in code ? code : v;
    const debut = Number(lu?.["byteOffset"] ?? 0), taille = Number(lu?.["byteLength"]);
    if (!a || !v || !lu || !(debut >= 0) || !(taille >= 0) || debut + taille > source.bin.byteLength || a["sparse"] !== undefined || longueur + taille > 2 * source.bin.byteLength + 4) {
      lisible = false;
      return 0;
    }
    morceaux.push({ octets: source.bin.subarray(debut, debut + taille), debut: longueur });
    if (lu === code) {
      vues.push({ buffer: 1, byteOffset: repli, ...garder(v, ["byteLength", "byteStride", "target"]), extensions: { [MESHOPT]: { buffer: 0, byteOffset: longueur, byteLength: taille, ...garder(code, ["byteStride", "mode", "count"]) } } });
      repli = aligne(repli + Number(v["byteLength"] ?? 0));
    } else vues.push({ buffer: 0, byteOffset: longueur, ...garder(v, ["byteLength", "byteStride", "target"]) });
    longueur = aligne(longueur + taille);
    accesseurs.push({ bufferView: vues.length - 1, ...garder(a, ["componentType", "count", "type", "min", "max"]) });
    accesseurGarde.set(i, accesseurs.length - 1);
    return accesseurs.length - 1;
  };
  const maillage = (i: number): number => {
    const deja = maillageGarde.get(i);
    if (deja !== undefined) return deja;
    const primitives = liste(maillagesSource[i]?.["primitives"]).map((p) => {
      const a = objet(p["attributes"]);
      if (typeof a["POSITION"] !== "number" || typeof p["indices"] !== "number") lisible = false;
      return {
        attributes: Object.fromEntries(["POSITION", "NORMAL", "TEXCOORD_0"].filter((k) => typeof a[k] === "number").map((k) => [k, accesseur(a[k] as number)])),
        indices: accesseur(p["indices"] as number),
        ...garder(p, ["mode", "material"]),
      };
    });
    maillages.push({ primitives });
    maillageGarde.set(i, maillages.length - 1);
    return maillages.length - 1;
  };
  /** Boîte du maillage, dans son repère puis dans la scène ; les positions portent toujours leurs bornes (glTF 2.0). */
  const mesurer = (i: number, pose: readonly number[]) => {
    const primitives = maillagesSource[i]?.["primitives"];
    // Comptées avant d'être lues : le même maillage peut être posé par beaucoup de nœuds.
    mesures += Array.isArray(primitives) ? primitives.length : 0;
    if (mesures > MESURES_MAX) throw new SceneRefusee();
    for (const p of liste(primitives)) {
      const a = accesseursSource[objet(p["attributes"])["POSITION"] as number];
      const b = [nombres(a?.["min"]), nombres(a?.["max"])] as const;
      if (b[0].length !== 3 || b[1].length !== 3) {
        lisible = false;
        continue;
      }
      if (loin(b[0]) || loin(b[1])) eloigne = true;
      for (let c = 0; c < 8; c += 1) {
        const q = [0, 1, 2].map((k) => b[(c >> k) & 1]![k]!);
        for (let k = 0; k < 3; k += 1) {
          const v = pose[k]! * q[0]! + pose[4 + k]! * q[1]! + pose[8 + k]! * q[2]! + pose[12 + k]!;
          min[k] = Math.min(min[k]!, v);
          max[k] = Math.max(max[k]!, v);
        }
      }
    }
  };
  const texte = (genre: ObjetSitue["genre"], v: unknown) => {
    if (typeof v === "string" && texteSitue(v)) objets.push({ genre, texte: masquer(v) });
  };
  const noeud = (i: number, pose: readonly number[], chemin: ReadonlySet<number>): number | null => {
    const n = noeudsSource[i];
    if (!n || chemin.has(i) || chemin.size > PROFONDEUR_MAX || noeudGarde.has(i)) {
      lisible = false;
      return null;
    }
    const extras = objet(n["extras"]);
    if (extras["situe"] === true) return null;
    const place = matriceDe(n), monde = composer(pose, place), suite = new Set(chemin).add(i);
    if (loin(place)) eloigne = true;
    const f = objet(extras["fadi"]);
    const etiquette = f["etiquette"] === undefined ? null : garder(objet(f["etiquette"]), ["local", "numero", "nom", "surface", "niveau"]);
    if (etiquette) for (const k of ["numero", "nom", "niveau"]) texte("local", etiquette[k]);
    const objetEtiquete = f["objet"] === undefined ? null : garder(objet(f["objet"]), ["nature", "repere", "genre", "largeur", "hauteur", "niveau", "facade", "local"]);
    if (objetEtiquete) for (const k of ["repere", "niveau"]) texte("local", objetEtiquete[k]);
    if (typeof n["mesh"] === "number") mesurer(n["mesh"], monde);
    const sortie: Json = {
      ...garder(n, ["camera"]),
      ...(nombres(n["matrix"]).length === 16 ? { matrix: nombres(n["matrix"]) } : n["translation"] ? { translation: nombres(n["translation"]) } : {}),
      ...(typeof n["mesh"] === "number" ? { mesh: maillage(n["mesh"]) } : {}),
      ...(etiquette ? { extras: { fadi: { etiquette } } } : objetEtiquete ? { extras: { fadi: { objet: objetEtiquete } } } : typeof f["plan"] === "number" ? { extras: { fadi: { plan: f["plan"] } } } : {}),
    };
    noeuds.push(sortie);
    const index = noeuds.length - 1;
    noeudGarde.set(i, index);
    const enfants = nombres(n["children"]).flatMap((e) => noeud(e, monde, suite) ?? []);
    if (enfants.length) sortie["children"] = enfants;
    return index;
  };

  const racines = nombres(scene["nodes"]).flatMap((i) => noeud(i, matriceDe({}), new Set()) ?? []);
  const plans = liste(fadi["plans"]).map((p) => {
    for (const k of ["texte", "nom"]) texte("plan", p[k]);
    for (const k of ["position", "cible"]) if (loin(Object.values(objet(p[k])) as number[])) eloigne = true;
    return { ...garder(p, ["nature", "ref", "debut", "fin", "texte", "position", "cible", "duree", "nom", "coupe"]), camera: noeudGarde.get(p["camera"] as number) ?? 0 };
  });
  texte("presentation", fadi["nom"]);
  if (!lisible) return illisible;
  if (eloigne || (maillages.length && enDegres([min[0]!, min[2]!], [max[0]!, max[2]!]))) return { ok: false, motif: "geometrie-projetee" };

  const imagesSource = liste(j["images"]), texturesSource = liste(j["textures"]);
  const images: Json[] = [], textures: Json[] = [], textureGardee = new Map<number, number>();
  /** Texture d'une matière : son image nettoyée. Fadi n'écrit que du PNG et du JPEG dans le fichier ; toute autre forme est refusée. */
  const texture = (v: unknown): Json => {
    const i = objet(v)["index"] as number, deja = textureGardee.get(i);
    if (deja !== undefined) return { index: deja };
    const image = imagesSource[texturesSource[i]?.["source"] as number], vue = image && vuesSource[image["bufferView"] as number];
    const debut = Number(vue?.["byteOffset"] ?? 0), taille = Number(vue?.["byteLength"]);
    if (!vue || (vue["buffer"] ?? 0) !== 0 || vue["extensions"] !== undefined || !(debut >= 0) || !(taille > 0) || debut + taille > source.bin.byteLength || textures.length >= texturesSource.length) throw new SceneRefusee();
    const type = image["mimeType"] as string, net = octetsImageSansMetadonnees(type, source.bin.subarray(debut, debut + taille));
    if (!net) throw new SceneRefusee();
    vues.push({ buffer: 0, byteOffset: longueur, byteLength: net.length });
    morceaux.push({ octets: net, debut: longueur });
    longueur = aligne(longueur + net.length);
    images.push({ bufferView: vues.length - 1, mimeType: type });
    textures.push({ sampler: 0, source: images.length - 1 });
    textureGardee.set(i, textures.length - 1);
    return { index: textures.length - 1 };
  };
  // Seules les matières des maillages gardés emportent leur image : celle d'un objet retiré n'est plus dans le fichier.
  const employees = new Set(maillages.flatMap((x) => liste(x["primitives"]).map((p) => p["material"])));
  const matieres = matieresSource.map((m, i) => {
    const pbr = objet(m["pbrMetallicRoughness"]);
    return { ...garder(m, ["doubleSided", "alphaMode"]), pbrMetallicRoughness: { ...matiere(pbr), ...(pbr["baseColorTexture"] !== undefined && employees.has(i) ? { baseColorTexture: texture(pbr["baseColorTexture"]) } : {}) } };
  });
  const bin = new Uint8Array(longueur);
  for (const m of morceaux) bin.set(m.octets, m.debut);
  const json: Json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: racines, extras: { fadi: { ...garder(fadi, ["format", "version", "nom", "champDeVision", "objetsSitues"]), plans } } }],
    nodes: noeuds,
    ...(maillages.length ? { meshes: maillages, accessors: accesseurs, bufferViews: vues } : {}),
    ...(matieres.length ? { materials: matieres } : {}),
    ...(images.length ? { images, textures, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] } : {}),
    ...(j["cameras"] ? { cameras: liste(j["cameras"]).map((c) => garder(c, ["type", "perspective"])) } : {}),
    ...(longueur ? { buffers: [{ byteLength: longueur }, ...(repli ? [{ byteLength: repli, extensions: { [MESHOPT]: { fallback: true } } }] : [])] } : {}),
    ...(repli ? { extensionsUsed: [MESHOPT], extensionsRequired: [MESHOPT] } : {}),
  };
  return tropImbrique(json) ? illisible : { ok: true, scene: { json, bin }, objets };
}
const matiere = (m: Json): Json => ({ ...garder(m, ["metallicFactor", "roughnessFactor"]), ...(m["baseColorFactor"] ? { baseColorFactor: nombres(m["baseColorFactor"]) } : {}) });
const nombresOuTextes = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Le son montré : son flux audio seul (`sonSansMetadonnees`) ; `null` si son format ne se nettoie pas de façon sûre. */
function sonMontre(s: SonPlan): SonPlan | null {
  if (s.donnees.length > 1.4 * TAILLE_SON_MAX) return null;
  const net = sonSansMetadonnees(s.type, decoderBase64(s.donnees.slice(s.donnees.indexOf(",") + 1)));
  return net && { ...s, donnees: `data:${s.type};base64,${enBase64(net)}`, taille: net.length };
}

/** Copie montrable d'une présentation publiée, ou le motif du refus. */
/**
 * X-360 : une scène préparée sans ses objets situés (terrain, voisins, parcelle, site IFC…), composée à la publication
 * pour la version « sans abords » rangée à côté de l'autre. Même filtre que la copie montrée aux membres d'un projet ;
 * refusée avec son motif quand la scène ne se laisse pas filtrer.
 */
export function sceneSansSitues(octets: Uint8Array): { readonly ok: true; readonly scene: GltfDecompose } | CopieRefusee {
  try {
    const f = filtrerScene(octets);
    if (!f.ok) return f;
    if (f.objets.length) return { ok: false, motif: "texte-coordonnees", objets: f.objets };
    return { ok: true, scene: f.scene };
  } catch (e) {
    if (e instanceof SceneRefusee || e instanceof RangeError) return { ok: false, motif: "illisible" };
    throw e;
  }
}

export function presentationSansPosition(p: PresentationLue): PresentationSansPosition {
  try {
    return copier(p);
  } catch (e) {
    if (e instanceof SceneRefusee || e instanceof RangeError) return { ok: false, motif: "illisible" };
    throw e;
  }
}
function copier(p: PresentationLue): PresentationSansPosition {
  if (tropImbrique([p.ambiance, p.sons])) return { ok: false, motif: "illisible" };
  const complete = filtrerScene(p.scenes.complete);
  if (!complete.ok) return complete;
  const allegee = filtrerScene(p.scenes.allegee);
  if (!allegee.ok) return allegee;
  const objets = [...(texteSitue(p.nom) ? [{ genre: "presentation" as const, texte: masquer(p.nom) }] : []), ...complete.objets,
    ...Object.values(p.sons).filter((s) => [s.nom, s.source, s.licence].some((t) => t !== undefined && texteSitue(t))).map((s) => ({ genre: "son" as const, texte: masquer(s.nom) }))];
  const uniques = [...new Map([...objets, ...allegee.objets].map((o) => [`${o.genre}|${o.texte}`, o])).values()];
  if (uniques.length) return { ok: false, motif: "texte-coordonnees", objets: uniques };
  const sons = Object.entries(p.sons).map(([cle, s]) => ({ cle, nom: s.nom, montre: sonMontre(s) }));
  return {
    ok: true, nom: p.nom, scenes: { complete: glbDeScene(complete.scene), allegee: glbDeScene(allegee.scene) }, ambiance: p.ambiance,
    sons: Object.fromEntries(sons.flatMap((s) => (s.montre ? [[s.cle, s.montre]] : []))),
    sonsRetires: sons.flatMap((s) => (s.montre ? [] : [s.nom])),
  };
}
