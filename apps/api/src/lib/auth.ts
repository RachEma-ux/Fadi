import { hash, verify } from "@node-rs/argon2";
import type { Request, Response } from "express";
import { serialize } from "cookie";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "../db/client.js";
import { sandboxAgentsJetons, sessions, studioAgentTokens, users, type AccountStatus, type PlatformRole } from "../db/schema.js";
import { newId } from "./ids.js";
import { expirationSimple, MFA_PENDING_MS, newSessionTimes, SESSION_TOUCH_MS, sessionMfaVerified, sessionValid, slideExpiry } from "./security/auth-policy.js";
export { sessionMfaVerified };
import { randomToken, sha256Hex } from "./security/tokens.js";
import { signalerTempsReel } from "./temps-reel-signaux.js";

/**
 * Sessions serveur (docs/workstreams/users-management, phase 2).
 *
 * Le cookie porte un jeton aléatoire de 32 octets ; la base n'en garde que l'empreinte SHA-256 (`sessions.token_hash`).
 * Nom `__Host-fadi_sid` en production (exige `Secure`, `Path=/`, aucun `Domain`), `fadi_sid` en développement sur
 * http://localhost (UM-6). L'ancien cookie `fadi_session` est encore lu, puis remplacé (aucune déconnexion au déploiement).
 * Chaque requête relit la session et le compte : session révoquée, expirée (inactivité ou plafond absolu selon le rôle),
 * compte suspendu, fermé ou en suppression = non authentifié.
 */
const isProduction = () => process.env["NODE_ENV"] === "production";
export const SESSION_COOKIE_SECURE = "__Host-fadi_sid";
export const SESSION_COOKIE_DEV = "fadi_sid";
export const LEGACY_SESSION_COOKIE = "fadi_session";
export const sessionCookieName = () => (isProduction() ? SESSION_COOKIE_SECURE : SESSION_COOKIE_DEV);
/** Compatibilité des imports historiques (nom courant du cookie de session). */
export const SESSION_COOKIE = sessionCookieName();

const ARGON2_OPTIONS = {
  // OWASP-recommended baseline for Argon2id (2025/2026 guidance).
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
/** Préfixe d'un hachage aux paramètres courants ; tout autre préfixe est réhaché à la prochaine connexion réussie. */
const CURRENT_HASH_PREFIX = `$argon2id$v=19$m=${ARGON2_OPTIONS.memoryCost},t=${ARGON2_OPTIONS.timeCost},p=${ARGON2_OPTIONS.parallelism}$`;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  try {
    return await verify(hashValue, password, ARGON2_OPTIONS);
  } catch {
    // A malformed stored hash must never throw into the caller's control flow.
    return false;
  }
}

export function needsRehash(hashValue: string): boolean {
  return !hashValue.startsWith(CURRENT_HASH_PREFIX);
}

let dummyHash: Promise<string> | null = null;
/** Vérification factice (compte inconnu) : même coût qu'une vraie vérification, pour un temps de réponse constant. */
export async function verifyDummyPassword(password: string): Promise<void> {
  dummyHash ??= hashPassword("fadi-dummy-password-for-constant-time");
  await verifyPassword(await dummyHash, password);
}

export interface SessionUser {
  id: string;
  email: string;
  /** Nom affiché choisi dans Paramètres ; null tant que rien n'est saisi. */
  displayName: string | null;
  platformRole: PlatformRole;
  status: AccountStatus;
  mfaEnabled: boolean;
  /**
   * Cette session a prouvé la double authentification de l'activation courante (connexion par code TOTP ou de secours,
   * ou activation depuis elle). L'activation au niveau du compte ne rehausse jamais une session existante.
   */
  mfaVerified: boolean;
  emailVerified: boolean;
  /** Identifiant interne de la session courante (jamais le jeton). */
  sessionId: string;
}

export interface CreatedSession { id: string; token: string; expiresAt: Date; absoluteExpiresAt: Date }

/** Crée une session serveur ; seul le jeton renvoyé va dans le cookie, la base n'en garde que l'empreinte. */
export async function createSession(
  userId: string,
  role: PlatformRole,
  context: { userAgent?: string | null; ip?: string | null; mfaPending?: boolean; mfaVerifiedAt?: Date | null } = {},
  executor: Pick<typeof db, "insert"> = db,
): Promise<CreatedSession> {
  const now = new Date();
  const token = randomToken();
  const id = newId("ses");
  const times = context.mfaPending
    ? { expiresAt: new Date(now.getTime() + MFA_PENDING_MS), absoluteExpiresAt: new Date(now.getTime() + MFA_PENDING_MS) }
    : newSessionTimes(role, now);
  await executor.insert(sessions).values({
    id,
    userId,
    createdAt: now,
    tokenHash: sha256Hex(token),
    expiresAt: times.expiresAt,
    absoluteExpiresAt: times.absoluteExpiresAt,
    lastSeenAt: now,
    userAgent: context.userAgent?.slice(0, 300) ?? null,
    ip: context.ip ?? null,
    mfaPending: !!context.mfaPending,
    mfaVerifiedAt: context.mfaPending ? null : (context.mfaVerifiedAt ?? null),
  });
  return { id, token, ...times };
}

export async function revokeSessionById(sessionId: string): Promise<void> {
  await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  // Temps réel (Issue #283) : les connexions ouvertes par cette session relisent tout de suite leur droit.
  signalerTempsReel({ type: "session-compte", sessionId });
}

/** Révoque toutes les sessions du compte, sauf `exceptSessionId` ; renvoie le nombre de sessions révoquées. */
export async function revokeUserSessions(userId: string, exceptSessionId: string | null = null, executor: Pick<typeof db, "update"> = db): Promise<number> {
  const where = exceptSessionId
    ? and(eq(sessions.userId, userId), isNull(sessions.revokedAt), ne(sessions.id, exceptSessionId))
    : and(eq(sessions.userId, userId), isNull(sessions.revokedAt));
  const rows = await executor.update(sessions).set({ revokedAt: new Date() }).where(where).returning({ id: sessions.id });
  for (const r of rows) signalerTempsReel({ type: "session-compte", sessionId: r.id });
  return rows.length;
}

/**
 * Révoque tous les jetons d'agent (Studio et Planche) encore actifs d'un compte (changement ou réinitialisation du mot de passe,
 * suspension, suppression programmée, anonymisation) : un jeton (jusqu'à 90 jours) ne survit jamais à la perte de
 * confiance dans le compte. Renvoie le nombre de jetons révoqués.
 */
export async function revokeUserAgentTokens(userId: string, executor: Pick<typeof db, "update"> = db): Promise<number> {
  const rows = await executor.update(studioAgentTokens).set({ revokedAt: new Date() })
    .where(and(eq(studioAgentTokens.userId, userId), isNull(studioAgentTokens.revokedAt))).returning({ id: studioAgentTokens.id });
  // Jetons d'agent de la Planche (F23, lot 1) : même règle, même transaction.
  const planche = await executor.update(sandboxAgentsJetons).set({ revoqueLe: new Date() })
    .where(and(eq(sandboxAgentsJetons.proprietaireId, userId), isNull(sandboxAgentsJetons.revoqueLe))).returning({ id: sandboxAgentsJetons.id });
  return rows.length + planche.length;
}

/** Le jeton de session présenté par le client (cookie courant, sinon l'ancien `fadi_session`). */
export function sessionTokenFrom(cookies: Record<string, string | undefined>): { token: string; legacy: boolean } | null {
  const current = cookies[SESSION_COOKIE_SECURE] ?? cookies[SESSION_COOKIE_DEV];
  if (current) return { token: current, legacy: false };
  const legacy = cookies[LEGACY_SESSION_COOKIE];
  return legacy ? { token: legacy, legacy: true } : null;
}

type SessionRow = typeof sessions.$inferSelect;
type UserRow = typeof users.$inferSelect;

async function loadSession(token: string): Promise<{ session: SessionRow; user: UserRow } | null> {
  const rows = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, sha256Hex(token)))
    .limit(1);
  return rows[0] ?? null;
}

/** Colonnes du compte utiles à la session (BD-4.3) : pas les jsonb de préférences ni les secrets. */
type UserSession = Pick<UserRow, "id" | "email" | "displayName" | "platformRole" | "status" | "totpEnabledAt" | "emailVerifiedAt" | "deletionRequestedAt">;

/**
 * BD-4.3 (chantier base-donnees, constat Q5) : lecture de session à chaque requête, limitée aux colonnes utiles. La
 * ligne `users` entière portait les ensembles de l'Atelier et les préférences de notification (jsonb), le hachage du
 * mot de passe et le secret TOTP chiffré, relus pour rien à chaque appel.
 */
async function loadSessionCourte(token: string): Promise<{ session: SessionRow; user: UserSession } | null> {
  const rows = await db
    .select({
      session: sessions,
      user: {
        id: users.id, email: users.email, displayName: users.displayName, platformRole: users.platformRole, status: users.status,
        totpEnabledAt: users.totpEnabledAt, emailVerifiedAt: users.emailVerifiedAt, deletionRequestedAt: users.deletionRequestedAt,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, sha256Hex(token)))
    .limit(1);
  return rows[0] ?? null;
}

export function toSessionUser(user: Omit<UserSession, "deletionRequestedAt">, sessionId: string, session: { mfaVerifiedAt: Date | null } | null = null): SessionUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName ?? null,
    platformRole: user.platformRole,
    status: user.status,
    mfaEnabled: !!user.totpEnabledAt,
    mfaVerified: sessionMfaVerified(user, session),
    emailVerified: !!user.emailVerifiedAt,
    sessionId,
  };
}

/**
 * Résout un jeton en utilisateur. Une session révoquée, expirée, en attente de double authentification, ou d'un compte
 * qui n'est plus actif est traitée comme absente — un appel API ne doit jamais réimplémenter ces règles.
 */
export async function resolveSession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const row = await loadSessionCourte(token);
  if (!row || row.session.mfaPending) return null;
  const { session, user } = row;
  const now = new Date();
  if (user.status !== "active" || user.deletionRequestedAt) return null;
  if (!sessionValid({ ...session, absoluteExpiresAt: session.absoluteExpiresAt }, user.platformRole, now)) return null;
  // Échéance glissante, écrite au plus une fois par minute.
  if (!session.lastSeenAt || now.getTime() - session.lastSeenAt.getTime() > SESSION_TOUCH_MS) {
    await db.update(sessions).set({ lastSeenAt: now, expiresAt: slideExpiry(session, user.platformRole, now) }).where(eq(sessions.id, session.id));
  }
  return toSessionUser(user, session.id, session);
}

/**
 * Compte dont la session a simplement expiré (empreinte de son identifiant, que l'appareil compare au compte qu'il
 * connaît) ; `undefined` : toute autre fin. Lu seulement quand `resolveSession` a refusé le jeton.
 */
export async function sessionSimplementExpiree(token: string | undefined): Promise<string | undefined> {
  if (!token) return undefined;
  const row = await loadSessionCourte(token);
  return row && expirationSimple(row.session, row.user, new Date()) ? sha256Hex(row.user.id) : undefined;
}

/** Session « mot de passe vérifié, code attendu » (5 min) : renvoie le compte si elle est encore valable. */
export async function resolvePendingMfa(token: string | undefined): Promise<{ session: SessionRow; user: UserRow } | null> {
  if (!token) return null;
  const row = await loadSession(token);
  if (!row || !row.session.mfaPending || row.session.revokedAt) return null;
  if (row.session.expiresAt.getTime() <= Date.now()) return null;
  if (row.user.status !== "active" || row.user.deletionRequestedAt) return null;
  return row;
}

function cookieOptions(expires: Date) {
  return { httpOnly: true, sameSite: "lax" as const, secure: isProduction(), path: "/", expires };
}

/** Pose le cookie de session (expiration = plafond absolu) et efface l'ancien nom. */
export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.append("Set-Cookie", serialize(sessionCookieName(), token, cookieOptions(expiresAt)));
  res.append("Set-Cookie", serialize(LEGACY_SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), secure: false }));
}

export function clearSessionCookies(res: Response): void {
  res.append("Set-Cookie", serialize(sessionCookieName(), "", cookieOptions(new Date(0))));
  res.append("Set-Cookie", serialize(LEGACY_SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), secure: false }));
}

export const requestContext = (req: Request) => ({ userAgent: req.get("user-agent") ?? null, ip: req.ip ?? null });
