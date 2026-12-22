/**
 * Empreinte SHA-256 d'un dérivé terrain, gardée tant que le fichier est le même inode non modifié (revue K1, P3-3).
 * Une grille attestée en plusieurs lots ou une suite de profils ne rehachent plus tout le COG à chaque demande. La clé
 * réunit périphérique, inode, taille, mtime et ctime en nanosecondes : toute écriture ou substitution du fichier change
 * le ctime et force un nouveau calcul. L'appelant garde son contrôle « avant/après lecture » : le cache ne le remplace pas.
 */
import type { BigIntStats } from "node:fs";
import { stat } from "node:fs/promises";

const MAX_ENTREES = 32;
const cache = new Map<string, string>();

const cle = (chemin: string, s: BigIntStats) => [chemin, s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join("|");

/**
 * Empreinte du fichier tel que décrit par `avant`. Le calcul n'est mis en cache que si le fichier n'a pas changé
 * pendant le hachage (même clé relue après coup).
 */
export async function empreinteDerive(chemin: string, avant: BigIntStats,
  calculer: (chemin: string) => Promise<{ empreinte: string }>): Promise<string> {
  const k = cle(chemin, avant);
  const connue = cache.get(k);
  if (connue !== undefined) {
    // Entrée la plus récemment servie en fin de table : l'éviction retire la plus ancienne.
    cache.delete(k);
    cache.set(k, connue);
    return connue;
  }
  const { empreinte } = await calculer(chemin);
  if (cle(chemin, await stat(chemin, { bigint: true })) === k) {
    cache.set(k, empreinte);
    while (cache.size > MAX_ENTREES) cache.delete(cache.keys().next().value!);
  }
  return empreinte;
}

/** Réservé aux tests. */
export const viderEmpreintesDerives = (): void => cache.clear();
