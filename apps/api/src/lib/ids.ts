import { createHash, randomBytes, randomUUID } from "node:crypto";

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

/**
 * Identifiant d'un objet à créer sur demande du navigateur. Avec l'en-tête `Idempotency-Key`, la même demande (même
 * portée, même clé) rend toujours le même identifiant : l'insertion `ON CONFLICT DO NOTHING` ne crée alors qu'un objet,
 * même si la demande est renvoyée. Sans en-tête (ou illisible), l'identifiant est neuf.
 */
export function idDeDemande(prefix: string, portee: string, cle: string | undefined): string {
  if (!cle || !/^[A-Za-z0-9_-]{8,100}$/.test(cle)) return newId(prefix);
  return `${prefix}_${createHash("sha256").update(JSON.stringify([prefix, portee, cle])).digest("hex").slice(0, 36)}`;
}

/**
 * UUIDv7 (RFC 9562) : 48 bits d'horodatage en millisecondes, version 7, variante RFC, 74 bits aléatoires. Clé des
 * nouvelles tables dont l'identifiant est exposé (README des migrations) ; triable dans l'ordre de création.
 */
export function newUuidV7(maintenant: number = Date.now()): string {
  const o = randomBytes(16);
  let t = Math.max(0, Math.trunc(maintenant));
  for (let i = 5; i >= 0; i -= 1) { o[i] = t % 256; t = Math.floor(t / 256); }
  o[6] = (o[6]! & 0x0f) | 0x70;
  o[8] = (o[8]! & 0x3f) | 0x80;
  const h = o.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Forme canonique d'un UUID (minuscules ou majuscules) : à contrôler avant toute requête sur une colonne `uuid`. */
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
