/**
 * En-têtes des images de texture (F12, lot 5c, repris de #699) : type et taille en pixels lus dans les octets, jamais d'après l'en-tête
 * HTTP. Pur : ni base ni réseau.
 */
import { BORNES_ORIGINAL_TEXTURE, type FormatDerive, type TypeOriginalTexture } from "@parcours/sandbox-planche-model";

export const EMPREINTE_TEXTURE = /^[0-9a-f]{64}$/;
export const PRODUCTEUR = /^[a-z0-9][a-z0-9._-]{0,79}$/;

/** Type et taille en pixels d'une image d'après ses octets (PNG, JPEG, WebP) ; `null` si non reconnue. */
export function lireEnteteImage(o: Buffer): { readonly mime: TypeOriginalTexture; readonly largeur: number; readonly hauteur: number } | null {
  // PNG : signature, puis le bloc IHDR (largeur et hauteur sur 4 octets, gros-boutiste).
  if (o.length >= 24 && o.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && o.toString("latin1", 12, 16) === "IHDR")
    return { mime: "image/png", largeur: o.readUInt32BE(16), hauteur: o.readUInt32BE(20) };
  // JPEG : marqueurs jusqu'au premier début de trame (SOF0 à SOF15, hors DHT, JPG et DAC).
  if (o.length >= 4 && o[0] === 0xff && o[1] === 0xd8) {
    let i = 2;
    while (i + 9 < o.length) {
      if (o[i] !== 0xff) return null;
      const m = o[i + 1]!;
      if (m === 0xff) {
        i += 1;
        continue;
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2;
        continue;
      }
      const longueur = o.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { mime: "image/jpeg", hauteur: o.readUInt16BE(i + 5), largeur: o.readUInt16BE(i + 7) };
      if (m === 0xda || longueur < 2) return null;
      i += 2 + longueur;
    }
    return null;
  }
  // WebP : conteneur RIFF, puis VP8 (avec perte), VP8L (sans perte) ou VP8X (étendu).
  if (o.length >= 30 && o.toString("latin1", 0, 4) === "RIFF" && o.toString("latin1", 8, 12) === "WEBP") {
    const bloc = o.toString("latin1", 12, 16);
    if (bloc === "VP8 " && o[23] === 0x9d && o[24] === 0x01 && o[25] === 0x2a) return { mime: "image/webp", largeur: o.readUInt16LE(26) & 0x3fff, hauteur: o.readUInt16LE(28) & 0x3fff };
    if (bloc === "VP8L" && o[20] === 0x2f) {
      const b1 = o[21]!, b2 = o[22]!, b3 = o[23]!, b4 = o[24]!;
      return { mime: "image/webp", largeur: 1 + (((b2 & 0x3f) << 8) | b1), hauteur: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
    }
    if (bloc === "VP8X") return { mime: "image/webp", largeur: 1 + o.readUIntLE(24, 3), hauteur: 1 + o.readUIntLE(27, 3) };
  }
  return null;
}

const IDENTIFIANT_KTX2 = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Format et taille en pixels d'un dérivé d'après ses octets (WebP ou KTX2) ; `null` si non reconnu. */
export function lireEnteteDerive(o: Buffer): { readonly format: FormatDerive; readonly largeur: number; readonly hauteur: number } | null {
  if (o.length >= 28 && o.subarray(0, 12).equals(IDENTIFIANT_KTX2)) return { format: "ktx2", largeur: o.readUInt32LE(20), hauteur: o.readUInt32LE(24) };
  const i = lireEnteteImage(o);
  return i && i.mime === "image/webp" ? { format: "webp", largeur: i.largeur, hauteur: i.hauteur } : null;
}

/** Nom de fichier affichable : 1 à 120 caractères, sans chemin ni caractère de contrôle. */
export function nomValide(nom: string): boolean {
  return nom.length >= 1 && nom.length <= BORNES_ORIGINAL_TEXTURE.nomFichier && !/[\\/\u0000-\u001f]/.test(nom);
}

