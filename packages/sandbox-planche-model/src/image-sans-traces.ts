/**
 * Image déposée par une personne (famille F12, O71 ; visa du 25.12.2026) : ses octets sont débarrassés, avant tout dépôt
 * et toute copie dans la Planche, de ce qui raconte la photo (position, date, appareil, commentaires, vignettes et images
 * cachées à la suite). Le dessin peut être partagé par un lien. Pur : ni React, ni DOM.
 *
 * Règle : on garde une liste fermée de blocs, ceux qui servent à afficher les pixels ; tout le reste est retiré, y compris
 * un bloc inconnu. Les pixels ne sont pas ré-encodés. L'orientation, elle, vit dans les données retirées : elle est rendue
 * ici, et l'appelant l'applique aux pixels AVANT le retrait (`orientation` différente de 1).
 */
import { dimensionsImage, type TypeImageTexture } from "./textures.js";

export interface ImageSansTraces {
  readonly octets: Uint8Array<ArrayBuffer>;
  readonly type: TypeImageTexture;
  readonly largeurPx: number;
  readonly hauteurPx: number;
  /** Orientation Exif (1 à 8) écrite dans l'image reçue ; 1 = droite ou non dite. */
  readonly orientation: number;
}

const ascii = (o: Uint8Array, i: number, n: number): string => String.fromCharCode(...o.subarray(i, i + n));

function joindre(morceaux: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const r = new Uint8Array(morceaux.reduce((s, x) => s + x.length, 0));
  let i = 0;
  for (const x of morceaux) {
    r.set(x, i);
    i += x.length;
  }
  return r;
}

/** Orientation lue dans un bloc TIFF (Exif) ; 1 si elle manque ou n'est pas lisible. */
function orientationTiff(o: Uint8Array): number {
  if (o.length < 14) return 1;
  const petit = o[0] === 0x49 && o[1] === 0x49;
  if (!petit && !(o[0] === 0x4d && o[1] === 0x4d)) return 1;
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  const ifd = v.getUint32(4, petit);
  if (ifd + 2 > o.length) return 1;
  const n = v.getUint16(ifd, petit);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + 12 * k;
    if (e + 12 > o.length) return 1;
    if (v.getUint16(e, petit) === 0x0112) {
      const x = v.getUint16(e + 8, petit);
      return x >= 1 && x <= 8 ? x : 1;
    }
  }
  return 1;
}

/** Segments d'application gardés dans un JPEG : JFIF (sans sa vignette), profil de couleur, transformation Adobe. */
const segmentGarde = (m: number, s: Uint8Array): boolean => (m === 0xe0 && ascii(s, 0, 5) === "JFIF\0") || (m === 0xe2 && ascii(s, 0, 12) === "ICC_PROFILE\0") || (m === 0xee && ascii(s, 0, 5) === "Adobe");

/** Un segment JFIF porte parfois une vignette : elle est retirée (dimensions 0 × 0). */
function jfifNu(s: Uint8Array): Uint8Array {
  if (s.length < 14) return s;
  const r = s.slice(0, 14);
  r[12] = 0;
  r[13] = 0;
  return r;
}

function jpegSansTraces(o: Uint8Array): { octets: Uint8Array<ArrayBuffer>; orientation: number } | null {
  const morceaux: Uint8Array[] = [o.subarray(0, 2)];
  let orientation = 1;
  let i = 2;
  let balayage = false;
  while (i + 1 < o.length) {
    if (o[i] !== 0xff) return null;
    const m = o[i + 1]!;
    if (m === 0xff) {
      i++;
      continue;
    }
    if (m === 0xd9) {
      // Fin de l'image : ce qui suit (vidéo d'une photo animée, seconde image) n'est pas repris.
      return balayage ? { octets: joindre([...morceaux, o.subarray(i, i + 2)]), orientation } : null;
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) return null;
    if (i + 4 > o.length) return null;
    const n = (o[i + 2]! << 8) | o[i + 3]!;
    const fin = i + 2 + n;
    if (n < 2 || fin > o.length) return null;
    const corps = o.subarray(i + 4, fin);
    if (m === 0xe1 && ascii(corps, 0, 6) === "Exif\0\0") orientation = orientationTiff(corps.subarray(6));
    if ((m >= 0xe0 && m <= 0xef) || m === 0xfe) {
      if (segmentGarde(m, corps)) {
        const c = m === 0xe0 ? jfifNu(corps) : corps;
        morceaux.push(Uint8Array.of(0xff, m, (c.length + 2) >> 8, (c.length + 2) & 0xff), c);
      }
      i = fin;
      continue;
    }
    morceaux.push(o.subarray(i, fin));
    i = fin;
    if (m === 0xda) {
      // Données de l'image : jusqu'au prochain marqueur qui n'est ni un octet échappé, ni un point de reprise.
      balayage = true;
      const debut = i;
      while (i + 1 < o.length && !(o[i] === 0xff && o[i + 1] !== 0x00 && !(o[i + 1]! >= 0xd0 && o[i + 1]! <= 0xd7) && o[i + 1] !== 0xff)) i++;
      if (i + 1 >= o.length) return null;
      morceaux.push(o.subarray(debut, i));
    }
  }
  return null;
}

/** Blocs gardés dans un PNG : l'image, sa palette, sa transparence et ses couleurs. */
const BLOCS_PNG: ReadonlySet<string> = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "bKGD", "pHYs"]);

function pngSansTraces(o: Uint8Array): { octets: Uint8Array<ArrayBuffer>; orientation: number } | null {
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  const morceaux: Uint8Array[] = [o.subarray(0, 8)];
  let orientation = 1;
  let i = 8;
  while (i + 12 <= o.length) {
    const n = v.getUint32(i);
    const nom = ascii(o, i + 4, 4);
    const fin = i + 12 + n;
    if (fin > o.length) return null;
    if (nom === "eXIf") orientation = orientationTiff(o.subarray(i + 8, i + 8 + n));
    if (BLOCS_PNG.has(nom)) morceaux.push(o.subarray(i, fin));
    if (nom === "IEND") return { octets: joindre(morceaux), orientation };
    i = fin;
  }
  return null;
}

/** Image PNG ou JPEG sans position, date, appareil ni commentaire ; `null` si elle n'est ni l'un ni l'autre, ou coupée. */
export function imageSansTraces(o: Uint8Array): ImageSansTraces | null {
  const d = dimensionsImage(o);
  if (!d) return null;
  const r = d.type === "image/png" ? pngSansTraces(o) : jpegSansTraces(o);
  return r ? { ...r, ...d } : null;
}
