/**
 * Images sans métadonnées : un appareil photo y écrit la position, un logiciel ses propres blocs. Les pixels ne changent
 * pas ; ce qui n'est pas nécessaire au rendu est laissé, où qu'il soit dans le fichier, et tout ce qui suit la fin de
 * l'image aussi. `null` : image illisible, ou d'un format qui ne sait pas être nettoyé.
 */
function assembler(parts: readonly Uint8Array[]): Uint8Array {
  const r = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    r.set(p, i);
    i += p.length;
  }
  return r;
}

const commencePar = (o: Uint8Array, i: number, marque: string) => [...marque].every((c, k) => o[i + k] === c.charCodeAt(0));

/** Segments gardés : ceux du décodage, le JFIF sans vignette et l'Adobe (couleurs), à leur taille exacte. */
function segmentUtile(o: Uint8Array, i: number, marque: number, longueur: number): boolean {
  if (marque === 0xe0) return longueur === 16 && commencePar(o, i + 4, "JFIF\0");
  if (marque === 0xee) return longueur === 14 && commencePar(o, i + 4, "Adobe");
  return marque >= 0xc0 && marque <= 0xdd && marque !== 0xd8 && marque !== 0xd9;
}

export function jpegSansMetadonnees(o: Uint8Array): Uint8Array | null {
  if (o[0] !== 0xff || o[1] !== 0xd8) return null;
  const parts = [o.subarray(0, 2)];
  let i = 2;
  while (i + 1 < o.length) {
    if (o[i] !== 0xff) return null;
    const m = o[i + 1]!;
    if (m === 0xff) {
      i += 1;
      continue;
    }
    if (m === 0xd9) return assembler([...parts, o.subarray(i, i + 2)]);
    if (i + 4 > o.length) return null;
    const longueur = (o[i + 2]! << 8) | o[i + 3]!, fin = i + 2 + longueur;
    if (longueur < 2 || fin > o.length) return null;
    if (segmentUtile(o, i, m, longueur)) parts.push(o.subarray(i, fin));
    i = fin;
    if (m !== 0xda) continue;
    // Données du balayage, jusqu'au prochain marqueur : une image progressive en enchaîne plusieurs.
    const debut = i;
    while (i + 1 < o.length && !(o[i] === 0xff && o[i + 1] !== 0 && o[i + 1] !== 0xff && !(o[i + 1]! >= 0xd0 && o[i + 1]! <= 0xd7))) i += 1;
    parts.push(o.subarray(debut, i));
  }
  return null;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Blocs PNG nécessaires au rendu ; les autres (textes, EXIF, date, blocs privés) sont laissés. */
const BLOCS_PNG = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "pHYs"]);
export function pngSansMetadonnees(o: Uint8Array): Uint8Array | null {
  if (!PNG.every((v, k) => o[k] === v)) return null;
  const parts = [o.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= o.length) {
    const longueur = ((o[i]! << 24) | (o[i + 1]! << 16) | (o[i + 2]! << 8) | o[i + 3]!) >>> 0;
    const fin = i + 12 + longueur;
    if (fin > o.length) return null;
    const type = String.fromCharCode(o[i + 4]!, o[i + 5]!, o[i + 6]!, o[i + 7]!);
    if (BLOCS_PNG.has(type)) parts.push(o.subarray(i, fin));
    if (type === "IEND") return assembler(parts);
    i = fin;
  }
  return null;
}

/** Photo reconnue à son contenu, jamais à son nom ni à son type annoncé. */
/** Blocs WebP nécessaires au rendu ; ICC, EXIF, XMP et blocs inconnus sont laissés, et l'en-tête étendu ne les annonce plus. */
const BLOCS_WEBP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"]);
export function webpSansMetadonnees(o: Uint8Array): Uint8Array | null {
  if (!commencePar(o, 0, "RIFF") || !commencePar(o, 8, "WEBP")) return null;
  const parts: Uint8Array[] = [];
  let i = 12, image = false;
  while (i + 8 <= o.length) {
    const nom = String.fromCharCode(...o.subarray(i, i + 4));
    const longueur = (o[i + 4]! | (o[i + 5]! << 8) | (o[i + 6]! << 16) | (o[i + 7]! << 24)) >>> 0;
    const fin = i + 8 + longueur + (longueur & 1);
    // Le bourrage du dernier bloc manque dans certains fichiers.
    if (i + 8 + longueur > o.length) return null;
    if (BLOCS_WEBP.has(nom)) {
      const bloc = new Uint8Array(fin - i);
      bloc.set(o.subarray(i, i + 8 + longueur));
      if (nom === "VP8X" && longueur > 0) bloc[8]! &= 0b00010010;
      parts.push(bloc);
      image ||= nom === "VP8 " || nom === "VP8L" || nom === "ANMF";
    }
    i = fin;
  }
  if (!image) return null;
  const corps = assembler(parts), n = corps.length + 4;
  return assembler([Uint8Array.of(0x52, 0x49, 0x46, 0x46, n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255, 0x57, 0x45, 0x42, 0x50), corps]);
}

export function photoSansMetadonnees(o: Uint8Array): { readonly mime: "image/jpeg" | "image/png"; readonly octets: Uint8Array } | null {
  const jpeg = jpegSansMetadonnees(o);
  if (jpeg) return { mime: "image/jpeg", octets: jpeg };
  const png = pngSansMetadonnees(o);
  return png && { mime: "image/png", octets: png };
}
