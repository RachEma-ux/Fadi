import type { Pool, PoolClient } from "pg";
import { connexionPerdue } from "../db/pool-options.js";

/** Un tour du travailleur avec une connexion prise au pool, rendue à la fin du tour (jamais gardée pendant la pause). */
export async function avecConnexion<T>(pool: Pick<Pool, "connect">, travail: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let erreur: Error | undefined;
  try {
    return await travail(client);
  } catch (e) {
    erreur = e instanceof Error ? e : new Error(String(e));
    throw e;
  } finally {
    // Remise avec l'erreur : le pool détruit la connexion au lieu de la réutiliser.
    client.release(erreur);
  }
}

export interface OptionsBoucle {
  /** Faux : un seul tour, toute erreur remonte (comportement des commandes ponctuelles). */
  continu: boolean;
  pauseMs: number;
  tour: () => Promise<void>;
  journal?: (ligne: string) => void;
  attendre?: (ms: number) => Promise<void>;
  /** Mode continu : battement écrit au début de chaque tour et de chaque pause (sonde de vie, `battement-travailleur.ts`). */
  battement?: (etape: "tour" | "pause") => void;
}

/**
 * Boucle d'un travailleur (terrain, acquisitions). En mode continu, un tour interrompu par la **perte de la connexion à
 * la base** est repris après la pause, au lieu d'arrêter le processus (essais B0e : 3 arrêts sur 3 à la coupure de la
 * base, conteneur `restart: "no"` par décision TER-D21). Toute autre erreur arrête le travailleur, comme avant.
 */
export async function boucleTravailleur(o: OptionsBoucle): Promise<void> {
  // eslint-disable-next-line no-console
  const journal = o.journal ?? ((l: string) => console.error(l));
  const attendre = o.attendre ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // Un battement impossible à écrire est journalisé une fois, sans arrêter le travail : la sonde le signalera.
  let battementEnPanne = false;
  const battre = (etape: "tour" | "pause") => {
    if (!o.continu || !o.battement) return;
    try {
      o.battement(etape);
      battementEnPanne = false;
    } catch (e) {
      if (!battementEnPanne) journal(`Battement non écrit (${(e as Error).message}) : la sonde de vie le signalera.`);
      battementEnPanne = true;
    }
  };
  do {
    battre("tour");
    try {
      await o.tour();
    } catch (e) {
      if (!o.continu || !connexionPerdue(e)) throw e;
      journal(`Base injoignable (${(e as Error).message}) : nouveau tour dans ${Math.round(o.pauseMs / 1000)} s.`);
    }
    if (o.continu) {
      battre("pause");
      await attendre(o.pauseMs);
    }
  } while (o.continu);
}
