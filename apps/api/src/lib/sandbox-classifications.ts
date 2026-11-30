/**
 * Tables de classification de la Planche (famille F16, lot 4, point 83 validé le 30.11.2026) : import et recherche.
 * Interface ≠ base de données : aucune table n'est écrite dans le code. Chaque table (nom + édition) vient d'un fichier
 * sourcé importé par l'administrateur, lu avec les règles du modèle de la Planche (`lireFichierClassification`), archivé
 * tel quel avec elle (`sandbox_classification_tables.contenu`) ; ses codes sont rangés dans `sandbox_classification_codes`.
 * Une table rangée ne change plus : une nouvelle édition est une nouvelle table.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { BORNES_CLASSIFICATION, estTexteClassification, lireFichierClassification, type CodeTable, type RefusLigneCode } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { audit } from "./audit.js";
import { newId } from "./ids.js";

export interface EnteteTable {
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
}

/** Nom, édition et source saisis : textes non vides dans leurs bornes. */
export function lireEnteteTable(b: Record<string, unknown>): EnteteTable | null {
  const { table, edition, source } = b;
  if (!estTexteClassification(table, BORNES_CLASSIFICATION.nom) || !estTexteClassification(edition, BORNES_CLASSIFICATION.edition) || !estTexteClassification(source, BORNES_CLASSIFICATION.source)) return null;
  return { nom: table.trim(), edition: edition.trim(), source: source.trim() };
}

export type JugementTable =
  | { readonly ok: true; readonly codes: readonly CodeTable[]; readonly refus: readonly RefusLigneCode[]; readonly niveaux: number }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes" | "aucun-code" | "table-existante"; readonly detail: string };

type Existe = (e: EnteteTable) => Promise<boolean>;
const existeHorsTransaction: Existe = async (e) => (await pool.query("SELECT 1 FROM sandbox_classification_tables WHERE lower(nom) = lower($1) AND lower(edition) = lower($2)", [e.nom, e.edition])).rowCount! > 0;

/** Juge un fichier : codes gardés, lignes refusées, niveaux ; refus entier si la table (nom + édition) est déjà rangée. */
export async function jugerTable(e: EnteteTable, texte: string, existe: Existe = existeHorsTransaction): Promise<JugementTable> {
  const lu = lireFichierClassification(texte);
  if (!lu.ok) return lu;
  if (!lu.codes.length) return { ok: false, erreur: "aucun-code", detail: "aucune ligne valable dans le fichier" };
  if (await existe(e)) return { ok: false, erreur: "table-existante", detail: `${e.nom} ${e.edition}` };
  return lu;
}

export interface TableRangee {
  readonly id: string;
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
  readonly fichier: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly codes: number;
}

interface LigneTable {
  id: string;
  nom: string;
  edition: string;
  source: string;
  fichier_nom: string;
  taille: number;
  empreinte: string;
  importe_le: Date;
  n: number;
}
const versTable = (l: LigneTable): TableRangee => ({ id: l.id, nom: l.nom, edition: l.edition, source: l.source, fichier: l.fichier_nom, taille: Number(l.taille), empreinte: l.empreinte, importeLe: (l.importe_le instanceof Date ? l.importe_le : new Date(l.importe_le)).toISOString(), codes: Number(l.n) });

/** Importe une table sous verrou (une à la fois) : archive le fichier tel quel, range les codes, journalise. */
export async function importerTable(compte: string, e: EnteteTable, fichier: string, octets: Buffer, ip: string | null): Promise<(JugementTable & { ok: false }) | { readonly ok: true; readonly table: TableRangee; readonly refus: readonly RefusLigneCode[]; readonly niveaux: number }> {
  const texte = new TextDecoder("utf-8").decode(octets);
  const empreinte = createHash("sha256").update(octets).digest("hex");
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE sandbox_classification_tables IN SHARE ROW EXCLUSIVE MODE`);
    const j = await jugerTable(e, texte, async (x) => (await tx.execute(sql`SELECT 1 FROM sandbox_classification_tables WHERE lower(nom) = lower(${x.nom}) AND lower(edition) = lower(${x.edition})`)).rows.length > 0);
    if (!j.ok) return j;
    const id = newId("sbxcls");
    await tx.execute(
      sql`INSERT INTO sandbox_classification_tables (id, nom, edition, source, fichier_nom, taille, empreinte, contenu, importe_par)
          VALUES (${id}, ${e.nom}, ${e.edition}, ${e.source}, ${fichier}, ${octets.length}, ${empreinte}, ${octets}, ${compte})`,
    );
    const lot = 1000;
    for (let i = 0; i < j.codes.length; i += lot) {
      const tranche = j.codes.slice(i, i + lot).map((c, k) => ({ code: c.code, libelle: c.libelle, parent: c.parent, rang: i + k }));
      await tx.execute(
        sql`INSERT INTO sandbox_classification_codes (table_id, code, libelle, parent, rang)
            SELECT ${id}, x->>'code', x->>'libelle', x->>'parent', (x->>'rang')::int FROM jsonb_array_elements(${JSON.stringify(tranche)}::jsonb) x`,
      );
    }
    await audit(tx, {
      actorId: compte,
      action: "admin.classification.imported",
      target: { type: "classification_table", id },
      metadata: { nom: e.nom, edition: e.edition, fichier, empreinte, codes: j.codes.length, refus: j.refus.length },
      ip,
    });
    const l = (await tx.execute<LigneTable & Record<string, unknown>>(sql`SELECT id, nom, edition, source, fichier_nom, taille, empreinte, importe_le, ${j.codes.length}::int AS n FROM sandbox_classification_tables WHERE id = ${id}`)).rows[0]!;
    return { ok: true as const, table: versTable(l), refus: j.refus, niveaux: j.niveaux };
  });
}

/** Tables rangées, les plus récentes d'abord. */
export async function listerTables(): Promise<readonly TableRangee[]> {
  const r = await pool.query<LigneTable>(
    `SELECT t.id, t.nom, t.edition, t.source, t.fichier_nom, t.taille, t.empreinte, t.importe_le, (SELECT count(*)::int FROM sandbox_classification_codes c WHERE c.table_id = t.id) AS n
       FROM sandbox_classification_tables t ORDER BY t.importe_le DESC, t.id LIMIT 500`,
  );
  return r.rows.map(versTable);
}

/** Le fichier archivé d'une table, octets en base 64 ; `null` si la table n'existe pas. */
export async function lireFichierTable(id: string): Promise<(TableRangee & { readonly contenu: string }) | null> {
  const r = await pool.query<LigneTable & { contenu: Buffer }>(
    `SELECT t.id, t.nom, t.edition, t.source, t.fichier_nom, t.taille, t.empreinte, t.importe_le, t.contenu, (SELECT count(*)::int FROM sandbox_classification_codes c WHERE c.table_id = t.id) AS n
       FROM sandbox_classification_tables t WHERE t.id = $1`,
    [id],
  );
  const l = r.rows[0];
  return l ? { ...versTable(l), contenu: l.contenu.toString("base64") } : null;
}

export interface ResultatRecherche {
  readonly table: string;
  readonly edition: string;
  readonly source: string;
  readonly code: string;
  readonly libelle: string;
  /** Niveau du code dans sa table (1 = premier). */
  readonly niveau: number;
}

/** Bornes de la recherche (choix Fadi) : longueur du texte cherché, résultats par table. */
export const BORNES_RECHERCHE = { texte: 100, parTable: 30 } as const;

/**
 * Recherche par code (début) ou libellé (contient), sans casse, dans toutes les tables rangées : au plus
 * `BORNES_RECHERCHE.parTable` résultats par table, codes commençant par le texte d'abord, puis dans l'ordre du fichier.
 */
export async function chercherCodes(texte: string): Promise<{ readonly tables: number; readonly resultats: readonly ResultatRecherche[] }> {
  const q = texte.trim();
  const tables = Number((await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM sandbox_classification_tables")).rows[0]!.n);
  if (!q) return { tables, resultats: [] };
  const motif = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const debut = `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const r = await pool.query<{ nom: string; edition: string; source: string; code: string; libelle: string; niveau: number }>(
    `WITH RECURSIVE trouves AS (
       SELECT c.table_id, c.code, c.libelle, c.parent, c.rang, (c.code ILIKE $2) AS au_debut,
              row_number() OVER (PARTITION BY c.table_id ORDER BY (c.code ILIKE $2) DESC, c.rang) AS n
         FROM sandbox_classification_codes c
        WHERE c.code ILIKE $1 OR c.libelle ILIKE $1
     ), garde AS (SELECT * FROM trouves WHERE n <= $3),
     montee AS (
       SELECT g.table_id, g.code, g.parent, 1 AS niveau, ARRAY[g.code] AS vus FROM garde g
       UNION ALL
       SELECT m.table_id, m.code, p.parent, m.niveau + 1, m.vus || p.code
         FROM montee m JOIN sandbox_classification_codes p ON p.table_id = m.table_id AND p.code = m.parent
        WHERE NOT p.code = ANY (m.vus) AND m.niveau < 50
     )
     SELECT t.nom, t.edition, t.source, g.code, g.libelle, (SELECT max(niveau) FROM montee m WHERE m.table_id = g.table_id AND m.code = g.code)::int AS niveau
       FROM garde g JOIN sandbox_classification_tables t ON t.id = g.table_id
      ORDER BY t.nom, t.edition, g.n`,
    [motif, debut, BORNES_RECHERCHE.parTable],
  );
  return { tables, resultats: r.rows.map((l) => ({ table: l.nom, edition: l.edition, source: l.source, code: l.code, libelle: l.libelle, niveau: l.niveau })) };
}
