/**
 * Accès de GeoData (9ᵉ module, ADR-GEODATA-02) : espace personnel idempotent, rôles GeoData, journal, contrôle d'accès aux
 * versions. Les autorisations ne dépendent que de l'identité vérifiée et des tables `geodata_*` : aucun projet, aucun
 * rôle de projet ni de plateforme n'entre dans une décision (INV-02, INV-03, GEO 04).
 */
import { SOURCE_PRIX_SERVIE } from "./prix-servie.js";
import type { Response } from "express";
import type { PoolClient, QueryResultRow } from "pg";
import { capacitesDe, estRoleGeoData, type Capacite, type RoleGeoData } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { newId } from "../ids.js";

export type Executeur = Pick<PoolClient, "query">;

export async function requete<T extends QueryResultRow = Record<string, unknown>>(sql: string, valeurs: unknown[] = [], ex: Executeur = pool): Promise<T[]> {
  const r = await ex.query<T>(sql, valeurs);
  return r.rows;
}

/** Transaction sur une connexion du pool (garde DB-3 comprise en test). */
export async function transaction<T>(
  f: (client: PoolClient) => Promise<T>,
  mode?: "lecture-coherente" | "ecriture-repetable",
): Promise<T> {
  const client = await pool.connect();
  // Retour arrière refusé : la connexion est dans un état inconnu, elle est fermée au lieu de revenir au pool.
  let perdue: Error | undefined;
  try {
    if (mode === "lecture-coherente") {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    } else {
      // Le niveau d'isolement se déclare dans le BEGIN : la garde DB-3 relit l'identité de la session avant chaque
      // requête, si bien qu'un SET TRANSACTION placé ensuite arriverait après une première lecture et serait refusé.
      await client.query(mode === "ecriture-repetable" ? "BEGIN ISOLATION LEVEL REPEATABLE READ" : "BEGIN");
      // BD-1.2 : les imports et publications GeoData relèvent le délai pour leur seule transaction.
      await client.query("SET LOCAL statement_timeout = '10min'");
    }
    const r = await f(client);
    await client.query("COMMIT");
    return r;
  } catch (e) {
    await client.query("ROLLBACK").catch((echec: unknown) => { perdue = echec instanceof Error ? echec : new Error(String(echec)); });
    throw e;
  } finally {
    client.release(perdue);
  }
}

/** Format commun des erreurs GeoData : code métier, message traduisible, champs concernés, réessai possible. */
export function erreur(res: Response, statut: number, code: string, message: string, extra: Record<string, unknown> = {}): void {
  res.status(statut).json({ error: code, message, ...extra });
}

/** Ressource absente ou d'un autre espace : même réponse, l'existence d'un objet privé n'est jamais révélée (GEO 08). */
export const introuvable = (res: Response) => erreur(res, 404, "not_found", "Ressource introuvable.");

/** Clé d'une demande de création reprise avec un autre contenu : l'objet déjà créé n'est pas rendu à sa place. */
export const demandeReprise = (res: Response) => erreur(res, 409, "demande_differente", "Cette demande a déjà été enregistrée avec un autre contenu. Rien n’a été créé : relancez l’enregistrement.");

export interface Espace {
  readonly id: string;
  readonly type: "personnel" | "collectif";
  readonly cree_le: string;
}

/**
 * Espace personnel du compte, créé au premier appel. Idempotent, y compris pour deux premières requêtes simultanées :
 * l'index unique partiel `geodata_espaces_personnel_uniq` arbitre et la relecture renvoie la ligne gagnante.
 * BD-8.5 (constat F-12) : lecture d'abord — appelé à chaque requête GeoData, tuiles comprises, il n'écrit plus que pour
 * le premier appel d'un compte (aucune écriture tentée par tuile, aucun identifiant gaspillé).
 */
export async function espacePersonnel(userId: string, ex: Executeur = pool): Promise<Espace> {
  const LIRE = "SELECT id, type, cree_le FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel'";
  const [existant] = await requete<Espace>(LIRE, [userId], ex);
  if (existant) return existant;
  await ex.query(
    "INSERT INTO geodata_espaces (id, type, proprietaire_id) VALUES ($1, 'personnel', $2) ON CONFLICT (proprietaire_id) WHERE type = 'personnel' DO NOTHING",
    [newId("gdesp"), userId],
  );
  const [e] = await requete<Espace>(LIRE, [userId], ex);
  return e!;
}

export async function rolesDe(userId: string, ex: Executeur = pool): Promise<RoleGeoData[]> {
  const lignes = await requete<{ role: string }>("SELECT role FROM geodata_roles WHERE user_id = $1 ORDER BY role", [userId], ex);
  return lignes.map((l) => l.role).filter(estRoleGeoData);
}

export async function capacites(userId: string) {
  return capacitesDe(await rolesDe(userId));
}

/**
 * Le compte porte-t-il encore une de ces capacités, au moment d'écrire ? À appeler dans la transaction du geste : la route
 * a vérifié avant, un retrait de rôle ou une suspension validés entre-temps l'emportent, et ceux en cours sont attendus.
 */
export async function porteEncore(c: Executeur, userId: string, ...une: Capacite[]): Promise<boolean> {
  const lignes = await requete<{ role: string; actif: boolean }>(`SELECT r.role, (u.status = 'active' AND u.deletion_requested_at IS NULL) AS actif FROM geodata_roles r JOIN users u ON u.id = r.user_id
      WHERE r.user_id = $1 ORDER BY r.role FOR SHARE OF r, u`, [userId], c);
  const tenues = capacitesDe(lignes.filter((l) => l.actif).map((l) => l.role).filter(estRoleGeoData));
  return une.some((x) => tenues.has(x));
}

/** Journal GeoData : jamais de coordonnée, de secret ni de contenu de fichier dans `details`. */
export async function journal(acteurId: string | null, action: string, ressource: string | null, resultat: "succes" | "refus" | "echec", details: Record<string, unknown> = {}, ex: Executeur = pool): Promise<void> {
  await ex.query("INSERT INTO geodata_journal (acteur_id, action, ressource, resultat, details) VALUES ($1, $2, $3, $4, $5)", [acteurId, action, ressource, resultat, JSON.stringify(details)]);
}

export { SOURCE_PRIX_SERVIE };

export { VERSION_CONSULTABLE, VERSION_SOURCE_PRIX_AUTORISEE } from "./version-consultable.js";

/** Fond cartographique déclaré par la configuration (`GEODATA_FONDS`) ; le fond neutre est toujours disponible. */
export interface Fond {
  readonly id: string;
  readonly libelle: string;
  readonly type: "neutre" | "raster";
  readonly tuiles?: readonly string[];
  readonly attribution: string;
  /** L'export d'une composition avec ce fond est-il autorisé par ses conditions ? */
  readonly export: boolean;
  readonly zoomMax?: number;
}

export const FOND_NEUTRE: Fond = { id: "neutre", libelle: "Fond neutre (sans fournisseur)", type: "neutre", attribution: "", export: true };

/** Fonds configurés : JSON `[{ id, libelle, tuiles: [url], attribution, export, zoomMax }]`. Une entrée invalide est ignorée. */
export function fondsConfigures(env: NodeJS.ProcessEnv = process.env): Fond[] {
  const fonds: Fond[] = [FOND_NEUTRE];
  try {
    const brut = env["GEODATA_FONDS"] ? (JSON.parse(env["GEODATA_FONDS"]) as unknown) : [];
    if (!Array.isArray(brut)) return fonds;
    for (const f of brut) {
      if (!f || typeof f !== "object") continue;
      const { id, libelle, tuiles, attribution, export: ex, zoomMax } = f as Record<string, unknown>;
      if (typeof id !== "string" || !/^[a-z0-9-]{2,40}$/.test(id) || id === "neutre" || typeof libelle !== "string" || typeof attribution !== "string" || attribution.trim().length < 3) continue;
      if (!Array.isArray(tuiles) || !tuiles.length || !tuiles.every((t) => typeof t === "string" && /^https:\/\/[^\s]+\{z\}[^\s]*\{x\}[^\s]*\{y\}/.test(t))) continue;
      fonds.push({ id, libelle, type: "raster", tuiles: tuiles as string[], attribution, export: ex === true, ...(typeof zoomMax === "number" ? { zoomMax } : {}) });
    }
  } catch {
    // Configuration illisible : seul le fond neutre est proposé (jamais un fond présenté comme fonctionnel à tort).
  }
  return fonds;
}

/** Activation progressive (D-GD-10) : `GEODATA_ENABLED=false` ferme toute l'API GeoData (404). */
export const geodataActive = (env: NodeJS.ProcessEnv = process.env) => env["GEODATA_ENABLED"] !== "false";
