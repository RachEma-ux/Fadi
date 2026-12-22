/**
 * GEO-OSM · Purge du journal des requêtes au fournisseur Overpass et du cache des mailles (migration 0126), passage horaire
 * des tâches de compte (`account-jobs.ts`). Durées fixes, écrites avec leur raison dans la migration :
 *  - journal : 30 jours (D-BD-11, durée des données techniques ; le budget ne lit que le jour courant). Le déclencheur du
 *    journal refuse toute suppression d'une ligne plus récente ;
 *  - cache : 90 jours après la dernière tentative (trois fois la validité de 30 jours d'une maille lue).
 * Par lots de 5 000 lignes, sous verrou consultatif (une seule instance à la fois).
 */
import type { Pool } from "pg";

export const RETENTION_OSM_REQUETES_JOURS = 30;
export const RETENTION_OSM_MAILLES_JOURS = 90;
const LOT = 5_000;

export const PURGES_OSM = {
  requetes: `DELETE FROM geodata_osm_requetes WHERE id IN (
      SELECT id FROM geodata_osm_requetes WHERE faite_le < now() - make_interval(days => $1) ORDER BY id LIMIT $2)`,
  // Maille lue : comptée depuis sa dernière lecture réussie (une relecture qui échoue ne la prolonge pas) ; maille jamais
  // lue : depuis sa dernière tentative.
  mailles: `DELETE FROM geodata_osm_mailles WHERE (espace_id, couche, maille) IN (
      SELECT espace_id, couche, maille FROM geodata_osm_mailles
      WHERE (etat = 'lue' AND lue_le < now() - make_interval(days => $1))
         OR (etat = 'non-evaluee' AND tentee_le < now() - make_interval(days => $1)) LIMIT $2)`,
} as const;

export interface BilanPurgeOsm { requetes: number; mailles: number; ignore?: "verrou-occupe" }

export async function purgerOsm(pool: Pick<Pool, "connect">): Promise<BilanPurgeOsm> {
  const bilan: BilanPurgeOsm = { requetes: 0, mailles: 0 };
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtext('fadi:geodata-osm-retention')) AS ok");
    if (!rows[0]?.ok) return { ...bilan, ignore: "verrou-occupe" };
    try {
      for (const [cle, jours] of [["requetes", RETENTION_OSM_REQUETES_JOURS], ["mailles", RETENTION_OSM_MAILLES_JOURS]] as const) {
        for (;;) {
          const r = await client.query(PURGES_OSM[cle], [jours, LOT]);
          bilan[cle] += r.rowCount ?? 0;
          if ((r.rowCount ?? 0) < LOT) break;
        }
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock(hashtext('fadi:geodata-osm-retention'))").catch(() => undefined);
    }
  } finally {
    client.release();
  }
  return bilan;
}
