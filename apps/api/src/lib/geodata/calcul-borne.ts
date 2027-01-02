/**
 * Calcul géométrique demandé par une personne : un seul à la fois par compte, un délai court, et l'arrêt en base dès que
 * le navigateur s'en va. Le délai vaut pour l'ensemble du calcul : chaque requête reçoit le temps qui reste, une seconde au
 * moins pour que le résultat déjà obtenu puisse s'enregistrer. Rien n'est écrit quand le calcul n'aboutit pas.
 */
import type { EventEmitter } from "node:events";
import type { QueryResult, QueryResultRow } from "pg";
import { pool } from "../../db/client.js";

export const DELAI_CALCUL_MS = 10_000;
const DELAI_REQUETE_MIN_MS = 1_000;
/** Calculs simultanés, tous comptes confondus : le reste du pool (10 connexions) sert les lectures et les annulations. */
export const CALCULS_SIMULTANES_MAX = 3;
let enCours = 0;

/** `57014` : requête arrêtée par son délai ou par une annulation. */
const arretee = (e: unknown) => (e as { code?: unknown } | null)?.code === "57014";

/** Connexion d'un calcul : chaque requête y reçoit le temps restant. */
export interface ClientCalcul {
  query<R extends QueryResultRow = any>(sql: string, valeurs?: unknown[]): Promise<QueryResult<R>>;
  /** Point de reprise d'une partie facultative, posé, gardé ou annulé sans toucher au délai. */
  partie(geste: "" | "RELEASE" | "ROLLBACK TO"): Promise<unknown>;
  /** Délai épuisé ou navigateur parti : une partie facultative ne commence plus. */
  fini(): boolean;
}

export type IssueCalcul<T> = { readonly etat: "fait"; readonly valeur: T } | { readonly etat: "occupe" } | { readonly etat: "sature" } | { readonly etat: "delai" } | { readonly etat: "abandonne" };

export async function calculBorne<T>(compte: string, reponse: Pick<EventEmitter, "once" | "off"> & { readonly destroyed: boolean }, f: (client: ClientCalcul) => Promise<T>): Promise<IssueCalcul<T>> {
  if (enCours >= CALCULS_SIMULTANES_MAX) return { etat: "sature" };
  enCours += 1;
  try {
    return await calculer(compte, reponse, f);
  } finally {
    enCours -= 1;
  }
}

const GESTES_PARTIE = { "": "SAVEPOINT partie", RELEASE: "RELEASE SAVEPOINT partie", "ROLLBACK TO": "ROLLBACK TO SAVEPOINT partie" } as const;
/** Délai de la requête qui suit, pour la transaction en cours : `SET LOCAL` avec la valeur en paramètre lié. */
const POSER_DELAI = "SELECT set_config('statement_timeout', $1, true)";

async function calculer<T>(compte: string, reponse: Parameters<typeof calculBorne>[1], f: (client: ClientCalcul) => Promise<T>): Promise<IssueCalcul<T>> {
  const client = await pool.connect();
  const fin = Date.now() + DELAI_CALCUL_MS;
  const borne: ClientCalcul = {
    query: async (sql, valeurs) => {
      await client.query(POSER_DELAI, [String(Math.max(DELAI_REQUETE_MIN_MS, fin - Date.now()))]);
      // L'annulation en base n'arrête que la requête en cours : reçue entre deux requêtes, elle est sans effet sur la suivante.
      if (parti) throw Object.assign(new Error("Navigateur parti : calcul abandonné."), { code: "57014" });
      return client.query(sql, valeurs);
    },
    partie: (geste) => client.query(GESTES_PARTIE[geste]),
    fini: () => parti || Date.now() >= fin,
  };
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
    await client.query(POSER_DELAI, [String(DELAI_CALCUL_MS)]);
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
    const valeur = await f(borne);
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
export async function sousDelai<T>(client: Pick<ClientCalcul, "partie">, f: () => Promise<T>): Promise<T | null> {
  await client.partie("");
  try {
    const r = await f();
    await client.partie("RELEASE");
    return r;
  } catch (e) {
    if (!arretee(e)) throw e;
    await client.partie("ROLLBACK TO");
    return null;
  }
}
