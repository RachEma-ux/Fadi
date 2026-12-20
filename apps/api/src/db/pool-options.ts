import type { Pool, PoolClient, PoolConfig } from "pg";

/** Entier positif lu dans l'environnement (0 admis : désactive le délai) ; valeur absente ou invalide → défaut. */
export function entier(env: Record<string, string | undefined>, cle: string, defaut: number): number {
  const v = env[cle];
  if (v === undefined || v.trim() === "") return defaut;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : defaut;
}

/**
 * Réglages du pool de l'API (chantier bases-de-donnees, BD-1). Sans eux, une requête ou une transaction restée ouverte
 * n'était jamais interrompue et l'attente d'une connexion libre était illimitée.
 * - `DB_POOL_MAX` (10) : connexions simultanées au plus ;
 * - `DB_STATEMENT_TIMEOUT_MS` (120 000) : durée maximale d'une instruction, appliquée par le serveur (0 = aucune) ;
 * - `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS` (120 000) : transaction ouverte et inactive fermée par le serveur (0 = aucune) ;
 * - `DB_CONNECTION_TIMEOUT_MS` (10 000) : attente maximale d'une connexion libre du pool ;
 * - `DB_IDLE_TIMEOUT_MS` (30 000) : une connexion inactive est rendue au serveur.
 * Les imports GeoData de référence tournent dans un processus séparé (`geodata-reference`) avec leurs propres connexions.
 */
export function optionsPool(connectionString: string, env: Record<string, string | undefined> = process.env): PoolConfig {
  return {
    connectionString,
    application_name: env["DB_APPLICATION_NAME"] || "fadi-api",
    max: Math.max(1, entier(env, "DB_POOL_MAX", 10)),
    idleTimeoutMillis: entier(env, "DB_IDLE_TIMEOUT_MS", 30_000),
    connectionTimeoutMillis: entier(env, "DB_CONNECTION_TIMEOUT_MS", 10_000),
    statement_timeout: entier(env, "DB_STATEMENT_TIMEOUT_MS", 120_000),
    idle_in_transaction_session_timeout: entier(env, "DB_IDLE_IN_TRANSACTION_TIMEOUT_MS", 120_000),
  };
}

/** Journal d'une erreur de connexion : une ligne JSON, sans requête ni identifiant de connexion. */
export type JournalPool = (ligne: string) => void;
// eslint-disable-next-line no-console
const journalParDefaut: JournalPool = (ligne) => console.error(ligne);

/**
 * Écoute les erreurs de toutes les connexions d'un pool, inactives **et prises** (robustesse, essais B0e du 6.12.2026).
 * `pg` émet « error » sur un `Client` quand le serveur coupe sa connexion (arrêt, redémarrage, `pg_terminate_backend`).
 * Le pool n'écoute que ses connexions inactives : une connexion prise par une requête ou une transaction au moment de
 * la coupure émettait un « error » que rien n'écoutait, et Node arrêtait le processus entier (API : 8 arrêts sur 8 après
 * charge ; travailleur terrain : 3 sur 3). La requête en cours échoue toujours normalement ; la connexion morte est
 * écartée par le pool à sa remise ; l'erreur est journalisée, sans requête ni identifiant.
 */
export function surveillerPool(pool: Pool, nom: string, journal: JournalPool = journalParDefaut): Pool {
  const consigner = (message: string) => (err: Error) =>
    journal(JSON.stringify({ level: "error", message, pool: nom, code: (err as { code?: string }).code ?? null, detail: err.message }));
  pool.on("error", consigner("Connexion inactive à la base perdue."));
  const prise = consigner("Connexion à la base perdue.");
  pool.on("connect", (client: PoolClient) => { client.on("error", prise); });
  return pool;
}

/**
 * Codes d'une connexion perdue ou refusée (serveur arrêté, redémarré, injoignable) : la base reviendra. 08007
 * (`transaction_resolution_unknown`) : la connexion a cédé pendant un COMMIT, dont l'issue est inconnue (relu ensuite).
 */
const CODES_CONNEXION = new Set(["57P01", "57P02", "57P03", "08000", "08001", "08003", "08004", "08006", "08007", "ECONNREFUSED", "ECONNRESET", "EPIPE", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"]);

/** Vrai si l'erreur vient de la perte de la connexion à la base, et non d'une requête ou d'un traitement en défaut. */
export function connexionPerdue(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (!e) return false;
  if (typeof e.code === "string" && CODES_CONNEXION.has(e.code)) return true;
  const m = typeof e.message === "string" ? e.message : "";
  return /Connection terminated|connection timeout|timeout exceeded when trying to connect|Client has encountered a connection error/i.test(m);
}

/**
 * Pool d'un travailleur (terrain, acquisitions) : nom d'application, attente de connexion bornée, connexions inactives
 * rendues, détection TCP des connexions mortes. Pas de délai d'instruction ni de transaction inactive : un export garde
 * aujourd'hui sa transaction pendant `gdal_translate` (constat B0e séparé) ; un délai la couperait.
 */
export function optionsPoolTravailleur(connectionString: string | undefined, application: string): PoolConfig {
  return { connectionString, application_name: application, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, keepAlive: true };
}
