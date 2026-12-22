/**
 * Chiffrement des secrets stockés (secret TOTP, D-6) : AES-256-GCM, clé `FADI_ENCRYPTION_KEY` (32 octets en base64,
 * `openssl rand -base64 32`) lue dans l'environnement, jamais en base ni dans le dépôt. Sans clé valide, rien n'est
 * chiffré : l'appelant refuse l'opération (limite déclarée, jamais simulée).
 * Format : `v1.<iv base64url>.<tag base64url>.<chiffré base64url>`.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export class EncryptionUnavailable extends Error {
  constructor() { super("FADI_ENCRYPTION_KEY absente ou invalide (32 octets en base64)"); this.name = "EncryptionUnavailable"; }
}

export function encryptionKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const raw = env["FADI_ENCRYPTION_KEY"];
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

export function sealSecret(plain: string, key = encryptionKey()): string {
  if (!key) throw new EncryptionUnavailable();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function openSecret(sealed: string, key = encryptionKey()): string {
  if (!key) throw new EncryptionUnavailable();
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || data === undefined) throw new Error("secret scellé illisible");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/**
 * Format v2 (T11-1, secrets des fournisseurs de cartes) : `v2.<kid>.<iv>.<tag>.<chiffré>`.
 *
 * - `kid` : empreinte courte de la clé qui a scellé (jamais la clé) ; la rotation de `FADI_ENCRYPTION_KEY` garde
 *   l'ancienne clé dans `FADI_ENCRYPTION_KEY_PRECEDENTE` le temps de re-sceller (`aResceller`), puis la retire.
 * - Données associées (`lien`) : le contexte de la ligne (table, identifiant, nature). Un chiffré recopié dans une autre
 *   ligne ne s'ouvre pas.
 *
 * Le format v1 (secret TOTP) reste lu et écrit par `sealSecret` / `openSecret`, inchangés.
 */
export interface ClesChiffrement {
  readonly courante: Buffer | null;
  readonly precedente: Buffer | null;
}

const lireCle = (raw: string | undefined): Buffer | null => {
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
};

export function clesChiffrement(env: Record<string, string | undefined> = process.env): ClesChiffrement {
  return { courante: lireCle(env["FADI_ENCRYPTION_KEY"]), precedente: lireCle(env["FADI_ENCRYPTION_KEY_PRECEDENTE"]) };
}

/** Identifiant public d'une clé : 8 caractères d'une empreinte séparée (la clé n'en est pas déductible). */
export function kidDe(key: Buffer): string {
  return createHash("sha256").update("fadi-secret-box-kid:").update(key).digest("base64url").slice(0, 8);
}

export function sceller(plain: string, lien: string, cles: ClesChiffrement = clesChiffrement()): string {
  const key = cles.courante;
  if (!key) throw new EncryptionUnavailable();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(lien, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v2", kidDe(key), iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Ouvre un secret v2 avec la clé courante ou la précédente (selon son `kid`) ; lien différent ou chiffré altéré : erreur. */
export function ouvrir(scelle: string, lien: string, cles: ClesChiffrement = clesChiffrement()): string {
  const [v, kid, iv, tag, data, ...reste] = scelle.split(".");
  if (v !== "v2" || !kid || !iv || !tag || data === undefined || reste.length) throw new Error("secret scellé illisible");
  const key = [cles.courante, cles.precedente].find((k): k is Buffer => !!k && kidDe(k) === kid);
  if (!key) {
    if (!cles.courante) throw new EncryptionUnavailable();
    throw new Error("secret scellé par une clé de chiffrement absente");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(lien, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/** Vrai si le secret a été scellé par une autre clé que la courante (à re-sceller après une rotation). */
export function aResceller(scelle: string, cles: ClesChiffrement = clesChiffrement()): boolean {
  const kid = scelle.split(".")[1];
  return !!cles.courante && kid !== kidDe(cles.courante);
}
