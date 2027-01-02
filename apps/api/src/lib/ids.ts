import { createHash, randomBytes, randomUUID } from "node:crypto";

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

const cleLisible = (cle: string | undefined): cle is string => !!cle && /^[A-Za-z0-9_-]{8,100}$/.test(cle);

/**
 * Identifiant d'un objet à créer sur demande du navigateur. Avec l'en-tête `Idempotency-Key`, la même demande (même
 * portée, même clé) rend toujours le même identifiant : l'insertion `ON CONFLICT DO NOTHING` ne crée alors qu'un objet,
 * même si la demande est renvoyée. Sans en-tête (ou illisible), l'identifiant est neuf.
 */
export function idDeDemande(prefix: string, portee: string, cle: string | undefined): string {
  if (!cleLisible(cle)) return newId(prefix);
  return `${prefix}_${createHash("sha256").update(JSON.stringify([prefix, portee, cle])).digest("hex").slice(0, 36)}`;
}

/** Clés d'objet rangées : le même contenu, écrit dans un autre ordre, reste le même. */
const ordonne = (v: unknown): unknown => (Array.isArray(v) ? v.map(ordonne)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, ordonne(x)])) : v);
/**
 * Empreinte du contenu d'une demande de création, gardée avec l'objet créé ; `null` sans clé lisible. La clé, connue du
 * seul navigateur, y entre : l'empreinte rangée ne confirme aucun contenu.
 */
export function empreinteDeDemande(cle: string | undefined, contenu: unknown): string | null {
  return cleLisible(cle) ? createHash("sha256").update(JSON.stringify([cle, ordonne(contenu)])).digest("hex") : null;
}
/** Une clé déjà utilisée pour un autre contenu ; un objet créé avant que l'empreinte soit gardée n'est pas mis en doute. */
export const demandeDifferente = (gardee: unknown, recue: string | null): boolean => typeof gardee === "string" && gardee !== recue;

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
