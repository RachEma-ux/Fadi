/**
 * Nuanciers de la Planche (famille F12, lot 3 ; validation 98 du 4.12.2026) : lecture et import.
 * Interface ≠ base de données : les teintes vivent en base (`sandbox_nuanciers_teintes`), chacune avec sa version, sa
 * source et le fichier d'où elle vient, archivé tel quel (`sandbox_bibliotheque_fichiers`, table commune avec les
 * bibliothèques d'éléments et de matières). Aucun nuancier n'est fourni par Fadi : RAL et NCS sont sous licence de leurs
 * éditeurs. Le serveur lit le fichier avec les règles du modèle de la Planche (`lireFichierNuancier`) et relit chaque
 * teinte rangée (`lireTeinteNuancier`) avant de la rendre : une ligne qui ne les passe pas n'est jamais rendue.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { lireFichierNuancier, lireTeinteNuancier, teintesAJour, type RefusLigneTeinte, type TeinteNuancier } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { audit } from "./audit.js";
import { newId } from "./ids.js";

interface LigneTeinte {
  nuancier: string;
  code: string;
  version: number;
  nom: string;
  couleur: string;
  source: string;
}

const versTeinte = (l: LigneTeinte): TeinteNuancier | null => lireTeinteNuancier({ nuancier: l.nuancier, code: l.code, version: Number(l.version), nom: l.nom, couleur: l.couleur, source: l.source });
const cle = (t: { nuancier: string; code: string; version: number }) => `${t.nuancier.trim().toLocaleLowerCase("fr")}\u0000${t.code.trim().toLocaleLowerCase("fr")}@${t.version}`;

export type TeinteLue = TeinteNuancier & { readonly fichier: { readonly id: string; readonly nom: string; readonly importeLe: string } };

/** Teintes à jour (version la plus haute de chaque code de chaque nuancier), avec leur fichier d'origine. */
export async function lireNuanciers(): Promise<readonly TeinteLue[]> {
  const r = await pool.query<LigneTeinte & { fichier_id: string; fichier_nom: string; importe_le: Date }>(
    `SELECT t.nuancier, t.code, t.version, t.nom, t.couleur, t.source, t.fichier_id, f.nom AS fichier_nom, f.importe_le
       FROM sandbox_nuanciers_teintes t JOIN sandbox_bibliotheque_fichiers f ON f.id = t.fichier_id`,
  );
  const fichiers = new Map<string, { id: string; nom: string; importeLe: string }>();
  const lues: TeinteNuancier[] = [];
  for (const l of r.rows) {
    const t = versTeinte(l);
    if (!t) continue;
    lues.push(t);
    fichiers.set(cle(t), { id: l.fichier_id, nom: l.fichier_nom, importeLe: l.importe_le.toISOString() });
  }
  return teintesAJour(lues).map((t) => ({ ...t, fichier: fichiers.get(cle(t))! }));
}

/** Refus d'une teinte déjà rangée à la même version avec d'autres valeurs : une version rangée ne change jamais. */
export interface RefusVersionTeinte {
  readonly nuancier: string;
  readonly code: string;
  readonly version: number;
  readonly motif: "version-existante";
}

export type JugementImportNuancier =
  | { readonly ok: true; readonly nouvelles: readonly TeinteNuancier[]; readonly deja: readonly TeinteNuancier[]; readonly refus: readonly RefusLigneTeinte[]; readonly versions: readonly RefusVersionTeinte[] }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes" | "aucune-teinte"; readonly detail: string };

const memesValeurs = (a: TeinteNuancier, b: TeinteNuancier): boolean => a.nom === b.nom && a.couleur === b.couleur && a.source === b.source;

type Cle = { readonly nuancier: string; readonly code: string; readonly version: number };
type LireRanges = (cles: readonly Cle[]) => Promise<readonly LigneTeinte[]>;
const requeteRanges = (cles: readonly Cle[]) =>
  sql`SELECT nuancier, code, version, nom, couleur, source FROM sandbox_nuanciers_teintes
       WHERE (lower(nuancier), lower(code), version) IN (SELECT lower(x->>'nuancier'), lower(x->>'code'), (x->>'version')::int FROM jsonb_array_elements(${JSON.stringify(cles)}::jsonb) x)`;
const rangesHorsTransaction: LireRanges = async (cles) => (await db.execute<LigneTeinte & Record<string, unknown>>(requeteRanges(cles))).rows;

/** Juge un fichier contre la base : nouvelles, déjà rangées à l'identique, lignes refusées, versions déjà prises. */
export async function jugerFichierNuancier(texte: string, lireRanges: LireRanges = rangesHorsTransaction): Promise<JugementImportNuancier> {
  const lu = lireFichierNuancier(texte);
  if (!lu.ok) return lu;
  const nouvelles: TeinteNuancier[] = [];
  const deja: TeinteNuancier[] = [];
  const versions: RefusVersionTeinte[] = [];
  if (lu.teintes.length) {
    const lignes = await lireRanges(lu.teintes.map((t) => ({ nuancier: t.nuancier, code: t.code, version: t.version })));
    const ranges = new Map<string, TeinteNuancier | null>(lignes.map((l) => [cle({ ...l, version: Number(l.version) }), versTeinte(l)] as const));
    for (const t of lu.teintes) {
      const k = cle(t);
      if (!ranges.has(k)) nouvelles.push(t);
      else {
        const y = ranges.get(k);
        if (y && memesValeurs(y, t)) deja.push(t);
        else versions.push({ nuancier: t.nuancier, code: t.code, version: t.version, motif: "version-existante" });
      }
    }
  }
  if (!nouvelles.length && !deja.length) return { ok: false, erreur: "aucune-teinte", detail: "aucune ligne valable dans le fichier" };
  return { ok: true, nouvelles, deja, refus: lu.refus, versions };
}

export interface FichierNuancier {
  readonly id: string;
  readonly nom: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly teintes: number;
  /** Nuanciers que le fichier a apportés. */
  readonly nuanciers: readonly string[];
}

/**
 * Importe un fichier : le juge sous verrou (un import à la fois), archive ses octets tels quels (une seule fois par
 * empreinte), range les teintes nouvelles et journalise. Les lignes refusées ne sont pas rangées ; elles sont rendues.
 */
export async function importerFichierNuancier(compte: string, nom: string, octets: Buffer, ip: string | null): Promise<(JugementImportNuancier & { ok: false }) | { readonly ok: true; readonly fichier: FichierNuancier; readonly ajoutees: number; readonly deja: number; readonly refus: readonly RefusLigneTeinte[]; readonly versions: readonly RefusVersionTeinte[] }> {
  const texte = new TextDecoder("utf-8").decode(octets);
  const empreinte = createHash("sha256").update(octets).digest("hex");
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE sandbox_nuanciers_teintes IN SHARE ROW EXCLUSIVE MODE`);
    const jugement = await jugerFichierNuancier(texte, async (cles) => (await tx.execute<LigneTeinte & Record<string, unknown>>(requeteRanges(cles))).rows);
    if (!jugement.ok) return jugement;
    const insere = await tx.execute<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date }>(
      sql`INSERT INTO sandbox_bibliotheque_fichiers (id, nom, taille, empreinte, contenu, importe_par)
          VALUES (${newId("sbxbib")}, ${nom}, ${octets.length}, ${empreinte}, ${octets}, ${compte})
          ON CONFLICT (empreinte) DO NOTHING RETURNING id, nom, taille, empreinte, importe_le`,
    );
    const ligne = insere.rows[0] ?? (await tx.execute<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date }>(sql`SELECT id, nom, taille, empreinte, importe_le FROM sandbox_bibliotheque_fichiers WHERE empreinte = ${empreinte}`)).rows[0]!;
    for (const t of jugement.nouvelles) {
      await tx.execute(
        sql`INSERT INTO sandbox_nuanciers_teintes (nuancier, code, version, nom, couleur, source, fichier_id)
            VALUES (${t.nuancier}, ${t.code}, ${t.version}, ${t.nom}, ${t.couleur}, ${t.source}, ${ligne.id})`,
      );
    }
    const total = await tx.execute<{ n: number; nuanciers: string[] }>(sql`SELECT count(*)::int AS n, coalesce(array_agg(DISTINCT nuancier ORDER BY nuancier), '{}') AS nuanciers FROM sandbox_nuanciers_teintes WHERE fichier_id = ${ligne.id}`);
    await audit(tx, {
      actorId: compte,
      action: "admin.nuancier.imported",
      target: { type: "bibliotheque_fichier", id: ligne.id },
      metadata: { nom, empreinte, ajoutees: jugement.nouvelles.length, deja: jugement.deja.length, refus: jugement.refus.length, versionsExistantes: jugement.versions.length },
      ip,
    });
    const importeLe = ligne.importe_le instanceof Date ? ligne.importe_le.toISOString() : new Date(ligne.importe_le).toISOString();
    return {
      ok: true as const,
      fichier: { id: ligne.id, nom: ligne.nom, taille: Number(ligne.taille), empreinte: ligne.empreinte, importeLe, teintes: Number(total.rows[0]!.n), nuanciers: total.rows[0]!.nuanciers },
      ajoutees: jugement.nouvelles.length,
      deja: jugement.deja.length,
      refus: jugement.refus,
      versions: jugement.versions,
    };
  });
}

/** Fichiers de nuanciers importés, les plus récents d'abord, avec leurs teintes et leurs nuanciers. */
export async function listerFichiersNuanciers(): Promise<readonly FichierNuancier[]> {
  const r = await pool.query<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date; n: number; nuanciers: string[] }>(
    `SELECT f.id, f.nom, f.taille, f.empreinte, f.importe_le, t.n, t.nuanciers
       FROM sandbox_bibliotheque_fichiers f
       JOIN (SELECT fichier_id, count(*)::int AS n, array_agg(DISTINCT nuancier ORDER BY nuancier) AS nuanciers FROM sandbox_nuanciers_teintes GROUP BY fichier_id) t ON t.fichier_id = f.id
      ORDER BY f.importe_le DESC, f.id LIMIT 500`,
  );
  return r.rows.map((l) => ({ id: l.id, nom: l.nom, taille: l.taille, empreinte: l.empreinte, importeLe: l.importe_le.toISOString(), teintes: l.n, nuanciers: l.nuanciers }));
}
