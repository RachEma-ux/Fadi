/** glTF de fabricant : lecture locale des compagnons et préparation des buffers, sans moteur graphique ni réseau. */
import { ErreurImport } from "./echanges-import.js";
import { decoderBase64, lireConteneurGlb, lireConteneurGltf, lireGltfJson, type LectureScene } from "./formats-3d.js";

type Json = Record<string,unknown>;
const obj = (x: unknown): x is Json => !!x && typeof x === "object" && !Array.isArray(x);
const liste = (x: unknown): readonly unknown[] => Array.isArray(x) ? x : [];
const refuse = (motif: string): never => { throw new ErreurImport("illisible", motif); };
const entier = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const limiteOctets = 64 * 1024 * 1024;
const maxFichiers = 128;

export interface PieceGltf { readonly nom: string; readonly octets: Uint8Array }

function cheminLocal(raw: string, uri: boolean): string | null {
  let s = raw;
  if (uri) { try { s = decodeURIComponent(raw); } catch { return null; } }
  if (!s || s.length > 512 || s.startsWith("/") || /[\\:\x00-\x1f\x7f?#]/.test(s)) return null;
  const compris = s.split("/");
  if (compris.some((p) => !p || p === "..")) return null;
  return compris.filter((p) => p !== ".").join("/") || null;
}

export interface GltfLocal {
  readonly format: "gltf" | "glb";
  readonly entree: string;
  readonly json: Json;
  /** Vide pour le tampon de repli absent et réservé à des vues meshopt ; il ne doit jamais être lu avant préparation. */
  readonly tampons: Uint8Array[];
  readonly compagnons: readonly string[];
  readonly images: number;
  readonly normales: boolean;
}

export function preparerLotGltf(pieces: readonly PieceGltf[]): GltfLocal {
  if (pieces.length < 1 || pieces.length > maxFichiers || pieces.reduce((s, f) => s + f.octets.length, 0) > limiteOctets) refuse("Taille ou nombre de fichiers glTF au-delà de la limite.");
  const fichiers = new Map<string, Uint8Array>();
  for (const f of pieces) {
    const n = cheminLocal(f.nom, false) ?? refuse(`Nom local de fichier glTF invalide : « ${f.nom} ».`);
    if (fichiers.has(n)) refuse(`Fichier glTF en double : « ${n} ».`);
    fichiers.set(n, f.octets);
  }
  const entrees = [...fichiers.keys()].filter((n) => /\.gl(?:b|tf)$/i.test(n));
  if (entrees.length !== 1) refuse("Choisissez exactement un fichier .gltf ou .glb et ses compagnons.");
  const entree = entrees[0]!, met = fichiers.get(entree)!;
  const prefixe = entree.includes("/") ? entree.slice(0, entree.lastIndexOf("/") + 1) : "";
  const format = entree.toLowerCase().endsWith(".glb") ? "glb" : "gltf";
  const { json, bin } = format === "glb" ? lireConteneurGlb(met) : { json: lireConteneurGltf(new TextDecoder().decode(met)), bin: null };
  const compagnons = new Set<string>();
  const externe = (uri: string): Uint8Array => {
    const chemin = cheminLocal(uri, true) ?? refuse(`URI glTF non locale : « ${uri} ».`);
    const nom = prefixe + chemin;
    const v = fichiers.get(nom) ?? refuse(`Ressource manquante : « ${uri} ».`);
    compagnons.add(nom);
    return v;
  };
  const images = liste(json["images"]);
  for (const im of images) {
    if (!obj(im)) refuse("Image glTF invalide.");
    const uri = (im as Json)["uri"];
    if (uri !== undefined && typeof uri !== "string") refuse("URI d’image glTF invalide.");
    if (typeof uri === "string" && !uri.startsWith("data:")) externe(uri);
  }
  const tampons = liste(json["buffers"]).map((b, i) => {
    if (!obj(b) || !entier(b["byteLength"]) || b["byteLength"] > limiteOctets) return refuse(`Taille invalide du tampon glTF ${i}.`);
    const uri = b["uri"], extensions = b["extensions"];
    if (uri === undefined && i === 0 && bin) {
      if (bin.length < b["byteLength"] || bin.length - b["byteLength"] > 3) return refuse("Taille du tampon GLB incohérente.");
      return bin.subarray(0, b["byteLength"]);
    }
    if (uri === undefined && obj(extensions) && obj(extensions["EXT_meshopt_compression"]) && extensions["EXT_meshopt_compression"]["fallback"] === true) return new Uint8Array();
    if (typeof uri !== "string") return refuse(`Tampon glTF ${i} sans données.`);
    const data = /^data:[^,]*;base64,([A-Za-z0-9+/=\r\n]*)$/.exec(uri);
    const a = data ? decoderBase64(data[1]!) : externe(uri);
    if (a.length !== b["byteLength"]) return refuse(`Taille incohérente du tampon glTF ${i}.`);
    return a;
  });
  if (tampons.reduce((s, a) => s + a.length, 0) > limiteOctets) refuse("Taille des tampons glTF au-delà de la limite.");
  const normales = liste(json["meshes"]).some((m) => obj(m) && liste(m["primitives"]).some((p) => obj(p) && obj(p["attributes"]) && p["attributes"]["NORMAL"] !== undefined));
  return { format, entree, json, tampons, compagnons: [...compagnons], images: images.length, normales };
}

export function lireLotGltfLocal(pieces: readonly PieceGltf[]): { lecture: LectureScene; fichier: GltfLocal } {
  const fichier = preparerLotGltf(pieces);
  return { fichier, lecture: lireGltfJson(fichier.json, null, fichier.format, { tampons: fichier.tampons }) };
}

export interface DecodeurMeshopt {
  decoder(sortie: Uint8Array, compte: number, pas: number, entree: Uint8Array, mode: string, filtre: string): void | Promise<void>;
}

export async function decomprimerMeshopt(fichier: GltfLocal, charge: () => Promise<DecodeurMeshopt>): Promise<GltfLocal & { readonly vuesLues: number }> {
  const vues = liste(fichier.json["bufferViews"]);
  const code = "EXT_meshopt_compression";
  let total = 0;
  const travail: { index: number; taille: number; compte: number; pas: number; mode: string; filtre: string; entree: Uint8Array; vue: Json }[] = [];
  for (const [index, vue] of vues.entries()) {
    if (!obj(vue)) continue;
    const extensions = vue["extensions"];
    if (!obj(extensions) || !Object.prototype.hasOwnProperty.call(extensions, code)) continue;
    const p = extensions[code];
    if (!obj(p)) return refuse(`Compression meshopt invalide (vue ${index}).`);
    const { count: compte, byteStride: pas, byteLength: longueur, buffer: b, mode } = p;
    const offset = p["byteOffset"] ?? 0;
    const filtre = p["filter"] ?? "NONE";
    if (!entier(compte) || compte === 0 || !entier(pas) || pas === 0 || pas > 256 || !entier(longueur) || longueur === 0 || !entier(b) || !entier(offset) ||
        typeof mode !== "string" || !["ATTRIBUTES","TRIANGLES","INDICES"].includes(mode) ||
        typeof filtre !== "string" || !["NONE","OCTAHEDRAL","QUATERNION","EXPONENTIAL"].includes(filtre)) return refuse(`Paramètres meshopt invalides (vue ${index}).`);
    if (mode === "ATTRIBUTES" ? pas % 4 !== 0 : ![2,4].includes(pas) || filtre !== "NONE" || (mode === "TRIANGLES" && compte % 3 !== 0)) return refuse(`Stride ou mode meshopt incompatible (vue ${index}).`);
    if ((filtre === "OCTAHEDRAL" && ![4,8].includes(pas)) || (filtre === "QUATERNION" && pas !== 8)) return refuse(`Filtre meshopt incompatible (vue ${index}).`);
    const source = fichier.tampons[b], taille = compte * pas;
    if (!source || offset + longueur > source.length || taille !== vue["byteLength"] || (vue["byteStride"] !== undefined && vue["byteStride"] !== pas)) return refuse(`Vue meshopt hors tampon ou taille incohérente (vue ${index}).`);
    total += taille;
    if (total > limiteOctets) return refuse("Limite des sorties meshopt dépassée.");
    travail.push({ index, taille, compte, pas, mode, filtre, entree: source.subarray(offset, offset + longueur), vue });
  }
  if (travail.length === 0) return { ...fichier, vuesLues: 0 };
  const d = await charge();
  const tampons = [...fichier.tampons], remplacees = [...vues];
  for (const w of travail) {
    const sortie = new Uint8Array(w.taille);
    try { await d.decoder(sortie, w.compte, w.pas, w.entree, w.mode, w.filtre); }
    catch { return refuse(`Décodage meshopt impossible (vue ${w.index}).`); }
    const { [code]: _compressee, ...restantes } = w.vue["extensions"] as Json;
    remplacees[w.index] = { ...w.vue, buffer: tampons.length, byteOffset: 0, extensions: restantes };
    tampons.push(sortie);
  }
  const json = { ...fichier.json, bufferViews: remplacees, extensionsRequired: liste(fichier.json["extensionsRequired"]).filter((e) => e !== code) };
  return { ...fichier, json, tampons, vuesLues: travail.length };
}

export interface PrimitiveDraco {
  readonly positions: readonly number[];
  readonly indices: readonly number[];
}
export interface DecodeurDraco {
  decoder(octets: Uint8Array, idPosition: number): Promise<PrimitiveDraco>;
  fermer?(): void;
}

export async function lireLotGltfAvecCompression(pieces: readonly PieceGltf[], options: {
  readonly meshopt: () => Promise<DecodeurMeshopt>;
  readonly draco: () => Promise<DecodeurDraco>;
}): Promise<{ lecture: LectureScene; fichier: GltfLocal; vuesMeshopt: number; primitivesDraco: number }> {
  const fichier = preparerLotGltf(pieces);
  for (const e of liste(fichier.json["extensionsRequired"])) {
    if (e !== "EXT_meshopt_compression" && e !== "KHR_draco_mesh_compression") return refuse(`Extension glTF requise non prise en charge : « ${String(e)} ».`);
  }
  const prepare = await decomprimerMeshopt(fichier, options.meshopt);
  const code = "KHR_draco_mesh_compression";
  const mailles = liste(prepare.json["meshes"]), vues = liste(prepare.json["bufferViews"]), accesseurs = liste(prepare.json["accessors"]);
  const taches: { cle: string; position: number; octets: Uint8Array; sommets: number; indices: number | null }[] = [];
  let limite = 0;
  for (const [im, maille] of mailles.entries()) {
    if (!obj(maille)) continue;
    for (const [ip, p] of liste(maille["primitives"]).entries()) {
      if (!obj(p) || !obj(p["extensions"]) || !Object.prototype.hasOwnProperty.call(p["extensions"], code)) continue;
      const cle = `m${im}p${ip}`, ext = p["extensions"][code];
      if (!obj(ext) || (p["mode"] ?? 4) !== 4 || !entier(ext["bufferView"]) || !obj(ext["attributes"]) || !entier(ext["attributes"]["POSITION"]) ||
          !obj(p["attributes"]) || !entier(p["attributes"]["POSITION"])) return refuse(`Primitive Draco invalide (${cle}).`);
      const vue = vues[ext["bufferView"]], position = accesseurs[p["attributes"]["POSITION"]];
      if (!obj(vue) || !entier(vue["buffer"]) || !entier(vue["byteLength"]) || vue["byteLength"] === 0 || !obj(position) ||
          position["type"] !== "VEC3" || position["componentType"] !== 5126 || !entier(position["count"]) || position["count"] === 0) {
        return refuse(`Vue ou accesseur Draco non pris en charge (${cle}).`);
      }
      const debut = vue["byteOffset"] ?? 0, b = prepare.tampons[vue["buffer"]];
      if (!b || !entier(debut) || debut + vue["byteLength"] > b.length) return refuse(`Vue Draco hors tampon (${cle}).`);
      let indices: number | null = null;
      if (p["indices"] !== undefined) {
        if (!entier(p["indices"])) return refuse(`Indices Draco invalides (${cle}).`);
        const a = accesseurs[p["indices"]];
        if (!obj(a) || a["type"] !== "SCALAR" || ![5121,5123,5125].includes(Number(a["componentType"])) || !entier(a["count"]) || a["count"] === 0 || a["count"] % 3 !== 0) {
          return refuse(`Indices Draco invalides (${cle}).`);
        }
        indices = a["count"];
      }
      limite += position["count"] * 12 + (indices ?? position["count"] * 6) * 4;
      if (limite > limiteOctets) return refuse("Limite des sorties Draco dépassée.");
      taches.push({ cle, position: ext["attributes"]["POSITION"], octets: b.subarray(debut, debut + vue["byteLength"]), sommets: position["count"], indices });
    }
  }
  const primitives = new Map<string, PrimitiveDraco>();
  if (taches.length) {
    const d = await options.draco();
    try {
      let total = 0;
      for (const t of taches) {
        let p: PrimitiveDraco;
        try { p = await d.decoder(t.octets, t.position); }
        catch { return refuse(`Décodage Draco impossible (${t.cle}).`); }
        total += 4 * (p.positions.length + p.indices.length);
        if (total > limiteOctets || p.positions.length !== t.sommets * 3 || !p.positions.every(Number.isFinite) ||
            p.indices.length === 0 || p.indices.length % 3 !== 0 || (t.indices !== null && p.indices.length !== t.indices) ||
            p.indices.some((i) => !entier(i) || i >= t.sommets)) return refuse(`Taille ou contenu Draco incohérent (${t.cle}).`);
        primitives.set(t.cle, p);
      }
    } finally { d.fermer?.(); }
  }
  const document = primitives.size ? { ...prepare.json, extensionsRequired: liste(prepare.json["extensionsRequired"]).filter((e) => e !== code) } : prepare.json;
  const lecture = lireGltfJson(document, null, fichier.format, { tampons: prepare.tampons, primitives });
  return { lecture, fichier, vuesMeshopt: prepare.vuesLues, primitivesDraco: primitives.size };
}

/** Enveloppe glTF 2.0 valide, sans scène, réservée à la restitution d'un lot d'archive interne. */
const CLE_ARCHIVE = "fadiLotGltfV1";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const encodeBase64 = (b: Uint8Array): string => {
  const blocs: string[] = [];
  let s = "";
  for (let i = 0; i < b.length; i += 3) {
    const x = b[i]!, y = b[i + 1] ?? 0, z = b[i + 2] ?? 0;
    s += alphabet[x >> 2]! + alphabet[((x & 3) << 4) | (y >> 4)]! + (i + 1 < b.length ? alphabet[((y & 15) << 2) | (z >> 6)]! : "=") + (i + 2 < b.length ? alphabet[z & 63]! : "=");
    if (s.length === 32768) { blocs.push(s); s = ""; }
  }
  blocs.push(s);
  return blocs.join("");
};
const limiteArchive = 60 * 1024 * 1024;

export function ecrireArchiveLotGltf(pieces: readonly PieceGltf[]): Uint8Array {
  // Une validation identique à la lecture garantit que l'enveloppe est réellement réouvrable.
  preparerLotGltf(pieces);
  const basse = pieces.reduce((s, x) => s + Math.ceil(x.octets.length / 3) * 4, 0);
  if (basse + 256 * 1024 > limiteArchive) return refuse("Le lot glTF dépasse la taille d’archivage du compte.");
  const paquet = {
    asset: { version: "2.0", generator: "Fadi" },
    extras: { [CLE_ARCHIVE]: { format: "fadi-gltf-originals/1", pieces: pieces.map((x) => ({ nom: x.nom, octets: x.octets.length, base64: encodeBase64(x.octets) })) } },
  };
  const bytes = new TextEncoder().encode(JSON.stringify(paquet));
  return bytes.length <= limiteArchive ? bytes : refuse("Le lot glTF dépasse la taille d’archivage du compte.");
}

export function lireArchiveLotGltf(octets: Uint8Array): readonly PieceGltf[] | null {
  if (octets.length > limiteArchive) return refuse("Le lot glTF dépasse la taille d’archivage du compte.");
  if (octets[0] !== 123 || !new TextDecoder().decode(octets.subarray(0,512)).includes(`"${CLE_ARCHIVE}"`)) return null; // JSON produit par ecrireArchiveLotGltf ; un GLB ou un glTF ordinaire reste traité normalement.
  let j: unknown;
  try { j = JSON.parse(new TextDecoder().decode(octets)); }
  catch { return null; }
  if (!obj(j) || !obj(j["extras"]) || !Object.prototype.hasOwnProperty.call(j["extras"], CLE_ARCHIVE)) return null;
  const h = j["extras"][CLE_ARCHIVE];
  if (!obj(j["asset"]) || j["asset"]["version"] !== "2.0" || !obj(h) || h["format"] !== "fadi-gltf-originals/1" || !Array.isArray(h["pieces"]) || h["pieces"].length < 1 || h["pieces"].length > maxFichiers) return refuse("Enveloppe du lot glTF invalide.");
  const resultats: PieceGltf[] = [];
  let taille = 0;
  for (const p of h["pieces"]) {
    if (!obj(p) || typeof p["nom"] !== "string" || !entier(p["octets"]) || typeof p["base64"] !== "string") return refuse("Pièce de l’archive glTF invalide.");
    const b = p["base64"];
    taille += p["octets"];
    if (taille > limiteOctets || b.length !== Math.ceil(p["octets"] / 3) * 4 || b.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b)) return refuse("Octets de l’archive glTF invalides.");
    const data = decoderBase64(b);
    if (data.length !== p["octets"]) return refuse("Taille de pièce du lot glTF incohérente.");
    resultats.push({ nom: p["nom"], octets: data });
  }
  preparerLotGltf(resultats);
  return resultats;
}

/** Identifie les compagnons par métadonnées du document avant toute lecture d'un autre fichier sélectionné. */
export function compagnonsGltfAttendus(piece: PieceGltf): readonly { readonly nom: string; readonly uri: string }[] {
  if (piece.octets.length > limiteOctets) return refuse("Taille du document glTF au-delà de la limite.");
  const chemin = cheminLocal(piece.nom, false) ?? refuse("Nom du document glTF invalide.");
  const repertoire = chemin.includes("/") ? chemin.slice(0, chemin.lastIndexOf("/") + 1) : "";
  const j = /\.glb$/i.test(chemin) ? lireConteneurGlb(piece.octets).json : lireConteneurGltf(new TextDecoder().decode(piece.octets));
  const trouves = new Map<string, string>();
  for (const x of [...liste(j["buffers"]), ...liste(j["images"])]) {
    if (!obj(x) || typeof x["uri"] !== "string" || x["uri"].startsWith("data:")) continue;
    const uri = x["uri"];
    const n = repertoire + (cheminLocal(uri, true) ?? refuse(`URI glTF non locale : « ${uri} ».`));
    trouves.set(n, uri);
  }
  return [...trouves].map(([nom,uri]) => ({ nom,uri }));
}
