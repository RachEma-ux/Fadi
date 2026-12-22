import { sql } from "drizzle-orm";
import type { db } from "../db/client.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Attente au plus d'un verrou de la ligne du projet : moins que l'attente d'une connexion, que les autres comptes partagent. */
export const ATTENTE_VERROU_MS = 8_000;

/** Borne l'attente de chaque verrou de la transaction ; au-delà, la base refuse (`55P03`) et l'API répond 503 « étude occupée ». */
export async function bornerAttenteVerrou(tx: Tx): Promise<void> {
  await tx.execute(sql`SELECT set_config('lock_timeout', ${String(ATTENTE_VERROU_MS)}, true)`);
}
