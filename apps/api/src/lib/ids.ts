import { createHash, randomUUID } from "node:crypto";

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
