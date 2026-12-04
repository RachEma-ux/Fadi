/**
 * Bibliothèque d'éléments de la Planche (écart 8 de l'audit des extensions, décision du maître d'ouvrage du 28.11.2026) :
 * lecture et import. Interface ≠ base de données : les éléments vivent en base (`sandbox_bibliotheque_elements`), chacun
 * avec sa version, sa source et le fichier d'où il vient, archivé tel quel (`sandbox_bibliotheque_fichiers`). Le serveur
 * lit le fichier avec les règles du modèle de la Planche (`lireFichierBibliotheque`), les mêmes que l'aperçu du navigateur,
 * et relit chaque élément rangé (`lireElementBibliotheque`) avant de le rendre : une ligne qui ne les passe pas n'est
 * jamais rendue.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { elementsAJour, lireElementBibliotheque, lireFichierBibliotheque, type ElementBibliotheque, type RefusLigne } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { audit } from "./audit.js";
import { newId } from "./ids.js";

interface LigneElement {
  id: string;
  version: number;
  genre: string;
  nom: string;
  source: string;
  parametres: unknown;
  fichier_id: string;
  fichier_nom: string;
  importe_le: Date;
}

const versElement = (l: LigneElement): ElementBibliotheque | null => lireElementBibliotheque({ id: l.id, version: l.version, genre: l.genre, nom: l.nom, source: l.source, parametres: l.parametres });

/** Éléments à jour (version la plus haute de chaque identifiant), avec leur fichier d'origine. */
export async function lireBibliotheque(): Promise<readonly (ElementBibliotheque & { readonly fichier: { readonly id: string; readonly nom: string; readonly importeLe: string } })[]> {
  const r = await pool.query<LigneElement>(
    `SELECT e.id, e.version, e.genre, e.nom, e.source, e.parametres, e.fichier_id, f.nom AS fichier_nom, f.importe_le
       FROM sandbox_bibliotheque_elements e JOIN sandbox_bibliotheque_fichiers f ON f.id = e.fichier_id`,
  );
  const fichiers = new Map<string, { id: string; nom: string; importeLe: string }>();
  const lus: ElementBibliotheque[] = [];
  for (const l of r.rows) {
    const e = versElement(l);
    if (!e) continue;
    lus.push(e);
    fichiers.set(`${e.id}@${e.version}`, { id: l.fichier_id, nom: l.fichier_nom, importeLe: l.importe_le.toISOString() });
  }
  return elementsAJour(lus).map((e) => ({ ...e, fichier: fichiers.get(`${e.id}@${e.version}`)! }));
}

/** Refus d'un élément déjà rangé à la même version avec d'autres valeurs : une version rangée ne change jamais. */
export interface RefusVersion {
  readonly id: string;
  readonly version: number;
  readonly motif: "version-existante";
}

export type JugementImport =
  | { readonly ok: true; readonly nouveaux: readonly ElementBibliotheque[]; readonly deja: readonly ElementBibliotheque[]; readonly refus: readonly RefusLigne[]; readonly versions: readonly RefusVersion[] }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes" | "aucun-element"; readonly detail: string };

const memesValeurs = (a: ElementBibliotheque, b: ElementBibliotheque): boolean => a.genre === b.genre && a.nom === b.nom && a.source === b.source && JSON.stringify(a.parametres) === JSON.stringify(b.parametres);

/** Lit les éléments déjà rangés sous ces identifiants et versions (pool ou transaction). */
type LireRanges = (cles: readonly { readonly id: string; readonly version: number }[]) => Promise<readonly LigneElement[]>;
const requeteRanges = (cles: readonly { readonly id: string; readonly version: number }[]) =>
  sql`SELECT id, version, genre, nom, source, parametres FROM sandbox_bibliotheque_elements
       WHERE (id, version) IN (SELECT x->>'id', (x->>'version')::int FROM jsonb_array_elements(${JSON.stringify(cles)}::jsonb) x)`;
const rangesHorsTransaction: LireRanges = async (cles) => (await db.execute<LigneElement & Record<string, unknown>>(requeteRanges(cles))).rows;

/** Juge un fichier contre la base : nouveaux, déjà rangés à l'identique, lignes refusées, versions déjà prises. */
export async function jugerFichierBibliotheque(texte: string, lireRanges: LireRanges = rangesHorsTransaction): Promise<JugementImport> {
  const lu = lireFichierBibliotheque(texte);
  if (!lu.ok) return lu;
  const nouveaux: ElementBibliotheque[] = [];
  const deja: ElementBibliotheque[] = [];
  const versions: RefusVersion[] = [];
  if (lu.elements.length) {
    const lignes = await lireRanges(lu.elements.map((e) => ({ id: e.id, version: e.version })));
    const ranges = new Map<string, ElementBibliotheque | null>(lignes.map((l) => [`${l.id}@${l.version}`, versElement(l)] as const));
    for (const e of lu.elements) {
      const cle = `${e.id}@${e.version}`;
      if (!ranges.has(cle)) nouveaux.push(e);
      else {
        const x = ranges.get(cle);
        if (x && memesValeurs(x, e)) deja.push(e);
        else versions.push({ id: e.id, version: e.version, motif: "version-existante" });
      }
    }
  }
  if (!nouveaux.length && !deja.length) return { ok: false, erreur: "aucun-element", detail: "aucune ligne valable dans le fichier" };
  return { ok: true, nouveaux, deja, refus: lu.refus, versions };
}

export interface FichierBibliotheque {
  readonly id: string;
  readonly nom: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly elements: number;
}

/**
 * Importe un fichier : le juge sous verrou (un import à la fois), archive ses octets tels quels (une seule fois par
 * empreinte), range les éléments nouveaux et journalise. Les lignes refusées ne sont pas rangées ; elles sont rendues.
 */
export async function importerFichierBibliotheque(compte: string, nom: string, octets: Buffer, ip: string | null): Promise<(JugementImport & { ok: false }) | { readonly ok: true; readonly fichier: FichierBibliotheque; readonly ajoutes: number; readonly deja: number; readonly refus: readonly RefusLigne[]; readonly versions: readonly RefusVersion[] }> {
  const texte = new TextDecoder("utf-8").decode(octets);
  const empreinte = createHash("sha256").update(octets).digest("hex");
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE sandbox_bibliotheque_elements IN SHARE ROW EXCLUSIVE MODE`);
    const jugement = await jugerFichierBibliotheque(texte, async (cles) => (await tx.execute<LigneElement & Record<string, unknown>>(requeteRanges(cles))).rows);
    if (!jugement.ok) return jugement;
    const insere = await tx.execute<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date }>(
      sql`INSERT INTO sandbox_bibliotheque_fichiers (id, nom, taille, empreinte, contenu, importe_par)
          VALUES (${newId("sbxbib")}, ${nom}, ${octets.length}, ${empreinte}, ${octets}, ${compte})
          ON CONFLICT (empreinte) DO NOTHING RETURNING id, nom, taille, empreinte, importe_le`,
    );
    const ligne = insere.rows[0] ?? (await tx.execute<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date }>(sql`SELECT id, nom, taille, empreinte, importe_le FROM sandbox_bibliotheque_fichiers WHERE empreinte = ${empreinte}`)).rows[0]!;
    for (const e of jugement.nouveaux) {
      await tx.execute(
        sql`INSERT INTO sandbox_bibliotheque_elements (id, version, genre, nom, source, parametres, fichier_id)
            VALUES (${e.id}, ${e.version}, ${e.genre}, ${e.nom}, ${e.source}, ${JSON.stringify(e.parametres)}::jsonb, ${ligne.id})`,
      );
    }
    const total = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM sandbox_bibliotheque_elements WHERE fichier_id = ${ligne.id}`);
    await audit(tx, {
      actorId: compte,
      action: "admin.bibliotheque.imported",
      target: { type: "bibliotheque_fichier", id: ligne.id },
      metadata: { nom, empreinte, ajoutes: jugement.nouveaux.length, deja: jugement.deja.length, refus: jugement.refus.length, versionsExistantes: jugement.versions.length },
      ip,
    });
    const importeLe = ligne.importe_le instanceof Date ? ligne.importe_le.toISOString() : new Date(ligne.importe_le).toISOString();
    return {
      ok: true as const,
      fichier: { id: ligne.id, nom: ligne.nom, taille: Number(ligne.taille), empreinte: ligne.empreinte, importeLe, elements: Number(total.rows[0]!.n) },
      ajoutes: jugement.nouveaux.length,
      deja: jugement.deja.length,
      refus: jugement.refus,
      versions: jugement.versions,
    };
  });
}

/** Fichiers importés, les plus récents d'abord, avec le nombre d'éléments qu'ils ont apportés. */
export async function listerFichiersBibliotheque(): Promise<readonly FichierBibliotheque[]> {
  const r = await pool.query<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date; n: number }>(
    `SELECT f.id, f.nom, f.taille, f.empreinte, f.importe_le, (SELECT count(*)::int FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id) AS n
       FROM sandbox_bibliotheque_fichiers f
      -- (F12, lot 2) Les fichiers de matières partagent l'archive ; ils sont listés avec la bibliothèque de matières.
      WHERE NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id)
        -- (F12, lot 3) Les fichiers de nuanciers aussi, listés avec les nuanciers.
        AND NOT EXISTS (SELECT 1 FROM sandbox_nuanciers_teintes t WHERE t.fichier_id = f.id)
      ORDER BY f.importe_le DESC, f.id LIMIT 500`,
  );
  return r.rows.map((l) => ({ id: l.id, nom: l.nom, taille: l.taille, empreinte: l.empreinte, importeLe: l.importe_le.toISOString(), elements: l.n }));
}

/** Un fichier archivé, octets tels qu'ils ont été reçus (base 64) ; `null` s'il n'existe pas. */
export async function lireFichierArchive(id: string): Promise<(FichierBibliotheque & { readonly contenu: string }) | null> {
  const r = await pool.query<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date; contenu: Buffer; n: number }>(
    `SELECT f.id, f.nom, f.taille, f.empreinte, f.importe_le, f.contenu, (SELECT count(*)::int FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id) AS n
       FROM sandbox_bibliotheque_fichiers f WHERE f.id = $1`,
    [id],
  );
  const l = r.rows[0];
  return l ? { id: l.id, nom: l.nom, taille: l.taille, empreinte: l.empreinte, importeLe: l.importe_le.toISOString(), elements: l.n, contenu: l.contenu.toString("base64") } : null;
}
