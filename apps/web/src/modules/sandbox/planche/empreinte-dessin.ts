/**
 * F19, lot 1 : empreinte d'un dessin (SHA-256 de son texte canonique, clés triées), pour reconnaître à l'ouverture une
 * copie de ce navigateur restée telle qu'elle a été acceptée par le serveur. Hachage natif du navigateur quand il existe
 * (rapide sur un gros dessin), sinon le hachage pur du modèle : même résultat.
 */
import { encoderUtf8, sha256Hex, texteCanonique, type Modele } from "@parcours/sandbox-planche-model";

export async function empreinteDessin(m: Modele): Promise<string> {
  const texte = texteCanonique(m);
  const subtil = globalThis.crypto?.subtle;
  if (subtil) {
    try {
      const octets = encoderUtf8(texte);
      const h = new Uint8Array(await subtil.digest("SHA-256", octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer));
      return Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("");
    } catch {
      // Contexte non sûr ou refus : hachage pur ci-dessous.
    }
  }
  return sha256Hex(texte);
}
