/**
 * Calcul géométrique demandé par une personne : un seul à la fois par compte, un délai court, et l'arrêt en base dès que
 * le navigateur s'en va. Rien n'est écrit quand le calcul n'aboutit pas.
 */
import type { EventEmitter } from "node:events";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";

export const DELAI_CALCUL_MS = 10_000;

/** `57014` : requête arrêtée par son délai ou par une annulation. */
const arretee = (e: unknown) => (e as { code?: unknown } | null)?.code === "57014";

export type IssueCalcul<T> = { readonly etat: "fait"; readonly valeur: T } | { readonly etat: "occupe" } | { readonly etat: "delai" } | { readonly etat: "abandonne" };

export async function calculBorne<T>(compte: string, reponse: Pick<EventEmitter, "once" | "off"> & { readonly destroyed: boolean }, f: (client: PoolClient) => Promise<T>): Promise<IssueCalcul<T>> {
  const client = await pool.connect();
  let parti = reponse.destroyed;
  let annulation: Promise<unknown> | undefined;
  let pid: number | undefined;
  const annuler = () => {
    parti = true;
    // La connexion n'est rendue qu'après cet envoi : l'annulation ne peut pas toucher la requête d'un autre.
    if (pid !== undefined) annulation ??= pool.query("SELECT pg_cancel_backend($1)", [pid]).catch(() => undefined);
  };
  reponse.once("close", annuler);
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL statement_timeout = ${DELAI_CALCUL_MS}`);
    const [verrou] = (await client.query<{ libre: boolean; pid: number }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended('geodata-calcul:' || $1, 0)) AS libre, pg_backend_pid() AS pid", [compte])).rows;
    if (!verrou?.libre) {
      await client.query("ROLLBACK");
      return { etat: "occupe" };
    }
    pid = verrou.pid;
    if (parti) {
      await client.query("ROLLBACK");
      return { etat: "abandonne" };
    }
    const valeur = await f(client);
    if (parti) {
      await annulation;
      await client.query("ROLLBACK");
      return { etat: "abandonne" };
    }
    await client.query("COMMIT");
    return { etat: "fait", valeur };
  } catch (e) {
    await annulation;
    await client.query("ROLLBACK").catch(() => undefined);
    if (parti) return { etat: "abandonne" };
    if (arretee(e)) return { etat: "delai" };
    throw e;
  } finally {
    reponse.off("close", annuler);
    await annulation;
    client.release();
  }
}

/** Partie facultative d'un calcul : `null` si elle dépasse le délai, la transaction restant utilisable. */
export async function sousDelai<T>(client: PoolClient, f: () => Promise<T>): Promise<T | null> {
  await client.query("SAVEPOINT partie");
  try {
    const r = await f();
    await client.query("RELEASE SAVEPOINT partie");
    return r;
  } catch (e) {
    if (!arretee(e)) throw e;
    await client.query("ROLLBACK TO SAVEPOINT partie");
    return null;
  }
}
