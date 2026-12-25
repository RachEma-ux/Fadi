/**
 * Tables de correspondance GeoData (CPT-328 / CPT-329, D-GD-29) : chargement et lecture de `geodata_correspondances`.
 *
 * Chargement (chaîne d'import, `geodata-reference --archiver`, donc à chaque démarrage de l'API avec l'import
 * automatique) : chaque fichier de `FICHIERS_CORRESPONDANCES`, déjà archivé tel quel dans `geodata_fichiers` par
 * l'archive qui précède, est lu et validé en entier (`lireFichierCorrespondances`, geodata-model) avant toute écriture.
 * Même empreinte que les lignes en base : rien n'est réécrit. Nouveau fichier : les domaines qu'il porte sont remplacés
 * en une seule transaction, sous verrou consultatif ; un fichier refusé ne touche à rien.
 *
 * Lecture (API) : un domaine de la liste fermée, réponse bornée (`LIMITE_LECTURE`). Requêtes paramétrées écrites en
 * entier (garde BD-2.5). Ce module n'ouvre aucun pool : il emprunte une connexion à celui qu'on lui donne (BD-8.2).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  accord, correspondancesFeenway, lireFichierCorrespondances, type CorrespondancesFeenway, type DomaineCorrespondance, type LigneCorrespondance,
} from "@parcours/geodata-model";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";

/** Fichiers de correspondances chargés en base (chemins relatifs au dossier des sources). */
export const FICHIERS_CORRESPONDANCES = [
  "correspondances/feenway-barometre-correspondances.csv",
  "correspondances/hcp-rgph2024-douars-colonnes.csv",
] as const;
export const VERROU_CORRESPONDANCES = "geodata_correspondances";
/** Nombre maximal de lignes rendues par une lecture d'un domaine. */
export const LIMITE_LECTURE = 500;

export interface BilanFichierCorrespondances {
  readonly chemin: string;
  readonly etat: "absent" | "inchange" | "charge";
  readonly lignes: number;
  readonly domaines: readonly DomaineCorrespondance[];
}

export const ligneBilanCorrespondances = (bilans: readonly BilanFichierCorrespondances[]): string =>
  `Tables de correspondance : ${bilans.map((b) => `${b.chemin} ${b.etat === "absent" ? "absent" : `${b.etat === "charge" ? "chargé" : "inchangé"} (${accord(b.lignes, "ligne")})`}`).join(" ; ")}.`;

/** Charge chaque fichier dans sa propre transaction ; une erreur sur un fichier est levée après le passage des autres. */
export async function chargerCorrespondances(source: SourceConnexions, dossier: string): Promise<BilanFichierCorrespondances[]> {
  const bilans: BilanFichierCorrespondances[] = [];
  const erreurs: string[] = [];
  for (const chemin of FICHIERS_CORRESPONDANCES) {
    const plein = join(dossier, chemin);
    if (!existsSync(plein)) { bilans.push({ chemin, etat: "absent", lignes: 0, domaines: [] }); continue; }
    const client = await source.connect();
    try {
      await client.query("BEGIN");
      bilans.push(await chargerFichierDans(client, chemin, readFileSync(plein)));
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => undefined);
      erreurs.push(`${chemin} : ${e instanceof Error ? e.message : e}`);
    } finally {
      client.release();
    }
  }
  if (erreurs.length) throw new Error(`${erreurs.join(" ; ")} (bilan : ${ligneBilanCorrespondances(bilans)})`);
  return bilans;
}

/** Écritures d'un fichier (transaction de l'appelant) ; exporté pour les tests. */
export async function chargerFichierDans(ex: Executeur, chemin: string, octets: Buffer): Promise<BilanFichierCorrespondances> {
  const empreinte = createHash("sha256").update(octets).digest("hex");
  const lecture = lireFichierCorrespondances(octets.toString("utf8"));
  if (!lecture.ok) {
    const cites = lecture.refus.slice(0, 10).map((r) => `ligne ${r.ligne} : ${r.motif}`).join(" ; ");
    throw new Error(`fichier refusé, rien n'est écrit (${accord(lecture.refus.length, "ligne refusée", "lignes refusées")} : ${cites})`);
  }
  // Le fichier doit être celui que l'archive garde tel quel (même chemin, même empreinte, non retiré).
  const archive = await ex.query<{ empreinte: string }>(
    "SELECT empreinte FROM geodata_fichiers WHERE chemin = $1 AND retire_le IS NULL", [chemin]);
  if (archive.rows[0]?.empreinte !== empreinte) throw new Error("fichier absent de l'archive ou archivé sous une autre empreinte : archiver d'abord (geodata-reference --archiver).");
  await ex.query("SELECT pg_advisory_xact_lock(hashtext($1))", [VERROU_CORRESPONDANCES]);
  const domaines = [...lecture.domaines];
  const deja = await ex.query<{ n: string; memes: boolean }>(
    `SELECT count(*)::text AS n, coalesce(bool_and(empreinte_fichier = $2 AND fichier_chemin = $3), false) AS memes
       FROM geodata_correspondances WHERE domaine = ANY($1::text[])`,
    [domaines, empreinte, chemin]);
  if (deja.rows[0]?.memes && Number(deja.rows[0].n) === lecture.lignes.length) {
    return { chemin, etat: "inchange", lignes: lecture.lignes.length, domaines };
  }
  // Remplacement des domaines portés par ce fichier, en entier (le fichier précédent reste archivé tel quel).
  await ex.query("DELETE FROM geodata_correspondances WHERE domaine = ANY($1::text[])", [domaines]);
  await ex.query(
    `INSERT INTO geodata_correspondances (domaine, cle, tableau, valeur, libelle, unite, ordre, source, fichier_chemin, empreinte_fichier, charge_le)
     SELECT x.domaine, x.cle, x.tableau, x.valeur, x.libelle, x.unite, x.ordre, x.source, $2, $3, now()
       FROM jsonb_to_recordset($1::jsonb) AS x(domaine text, cle text, tableau text, valeur text, libelle text, unite text, ordre integer, source text)`,
    [JSON.stringify(lecture.lignes), chemin, empreinte]);
  return { chemin, etat: "charge", lignes: lecture.lignes.length, domaines };
}

/** Lignes d'un domaine, rangées par ordre puis clé ; au plus `LIMITE_LECTURE`. */
export async function lireCorrespondances(ex: Executeur, domaine: DomaineCorrespondance): Promise<LigneCorrespondance[]> {
  const { rows } = await ex.query<LigneCorrespondance>(
    `SELECT domaine, cle, tableau, valeur, libelle, unite, ordre, source
       FROM geodata_correspondances WHERE domaine = $1 ORDER BY ordre, cle, tableau LIMIT $2`,
    [domaine, LIMITE_LECTURE]);
  return rows;
}

/** Correspondances FeenWay lues en base ; `null` quand une table manque (l'appelant refuse alors, rien n'est deviné). */
export async function lireCorrespondancesFeenway(ex: Executeur): Promise<CorrespondancesFeenway | null> {
  const { rows } = await ex.query<LigneCorrespondance>(
    `SELECT domaine, cle, tableau, valeur, libelle, unite, ordre, source
       FROM geodata_correspondances WHERE domaine = ANY($1::text[]) ORDER BY ordre, cle, tableau LIMIT $2`,
    [["feenway.type_bien", "feenway.transaction", "feenway.niveau", "feenway.unite"], LIMITE_LECTURE]);
  return correspondancesFeenway(rows);
}

/**
 * Correspondances FeenWay relues depuis le fichier livré du dossier des sources, sans base (témoins et essais hors base :
 * même fichier que celui chargé en base). `null` si le fichier manque ou est refusé.
 */
export function correspondancesFeenwayDuDossier(dossier: string): CorrespondancesFeenway | null {
  const plein = join(dossier, FICHIERS_CORRESPONDANCES[0]);
  if (!existsSync(plein)) return null;
  const lecture = lireFichierCorrespondances(readFileSync(plein, "utf8"));
  return lecture.ok ? correspondancesFeenway(lecture.lignes) : null;
}
