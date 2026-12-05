/**
 * Exigences BIM de la Planche (famille F16, lot 5, point 87 validé le 30.11.2026) : import et lecture. Interface ≠ base
 * de données : aucune exigence n'est écrite dans le code. Chaque ensemble (nom + édition) vient d'un fichier sourcé importé
 * par l'administrateur, lu avec les règles du modèle de la Planche (`lireFichierExigences`), archivé tel quel avec lui
 * (`sandbox_exigences_ensembles.contenu`). Un ensemble rangé ne change plus : une nouvelle édition est un autre ensemble.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { BORNES_EXIGENCES, lireEnsembleExigences, lireFichierExigences, type EnsembleExigences, type ExigenceBim, type RefusLigneExigence } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { audit } from "./audit.js";
import { newId } from "./ids.js";

const CONTROLE = /[\u0000-\u0008\u000b-\u001f]/;
const estTexte = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= max && !CONTROLE.test(v);

export interface EnteteEnsemble {
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
}

/** Nom, édition et source saisis : textes non vides dans leurs bornes. */
export function lireEnteteEnsemble(b: Record<string, unknown>): EnteteEnsemble | null {
  const { ensemble, edition, source } = b;
  if (!estTexte(ensemble, BORNES_EXIGENCES.nom) || !estTexte(edition, BORNES_EXIGENCES.edition) || !estTexte(source, BORNES_EXIGENCES.source)) return null;
  return { nom: ensemble.trim(), edition: edition.trim(), source: source.trim() };
}

export type JugementEnsemble =
  | { readonly ok: true; readonly exigences: readonly ExigenceBim[]; readonly refus: readonly RefusLigneExigence[]; readonly classes: number }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes" | "aucune-exigence" | "ensemble-existant"; readonly detail: string };

type Existe = (e: EnteteEnsemble) => Promise<boolean>;
const existeHorsTransaction: Existe = async (e) => (await pool.query("SELECT 1 FROM sandbox_exigences_ensembles WHERE lower(nom) = lower($1) AND lower(edition) = lower($2)", [e.nom, e.edition])).rowCount! > 0;

/** Juge un fichier : exigences gardées, lignes refusées ; refus entier si l'ensemble (nom + édition) est déjà rangé. */
export async function jugerEnsemble(e: EnteteEnsemble, texte: string, existe: Existe = existeHorsTransaction): Promise<JugementEnsemble> {
  const lu = lireFichierExigences(texte);
  if (!lu.ok) return lu;
  if (!lu.exigences.length) return { ok: false, erreur: "aucune-exigence", detail: "aucune ligne valable dans le fichier" };
  if (await existe(e)) return { ok: false, erreur: "ensemble-existant", detail: `${e.nom} ${e.edition}` };
  return lu;
}

export interface EnsembleRange {
  readonly id: string;
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
  readonly fichier: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly exigences: number;
}

interface LigneEnsemble {
  id: string;
  nom: string;
  edition: string;
  source: string;
  fichier_nom: string;
  taille: number;
  empreinte: string;
  importe_le: Date;
  exigences: unknown;
}
const versEnsemble = (l: LigneEnsemble): EnsembleRange => ({ id: l.id, nom: l.nom, edition: l.edition, source: l.source, fichier: l.fichier_nom, taille: Number(l.taille), empreinte: l.empreinte, importeLe: (l.importe_le instanceof Date ? l.importe_le : new Date(l.importe_le)).toISOString(), exigences: Array.isArray(l.exigences) ? l.exigences.length : 0 });

/** Importe un ensemble sous verrou (un à la fois) : archive le fichier tel quel, range les exigences, journalise. */
export async function importerEnsemble(compte: string, e: EnteteEnsemble, fichier: string, octets: Buffer, ip: string | null): Promise<(JugementEnsemble & { ok: false }) | { readonly ok: true; readonly ensemble: EnsembleRange; readonly refus: readonly RefusLigneExigence[] }> {
  const texte = new TextDecoder("utf-8").decode(octets);
  const empreinte = createHash("sha256").update(octets).digest("hex");
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE sandbox_exigences_ensembles IN SHARE ROW EXCLUSIVE MODE`);
    const j = await jugerEnsemble(e, texte, async (x) => (await tx.execute(sql`SELECT 1 FROM sandbox_exigences_ensembles WHERE lower(nom) = lower(${x.nom}) AND lower(edition) = lower(${x.edition})`)).rows.length > 0);
    if (!j.ok) return j;
    const id = newId("sbxexi");
    await tx.execute(
      sql`INSERT INTO sandbox_exigences_ensembles (id, nom, edition, source, exigences, fichier_nom, taille, empreinte, contenu, importe_par)
          VALUES (${id}, ${e.nom}, ${e.edition}, ${e.source}, ${JSON.stringify(j.exigences)}::jsonb, ${fichier}, ${octets.length}, ${empreinte}, ${octets}, ${compte})`,
    );
    await audit(tx, {
      actorId: compte,
      action: "admin.exigences.imported",
      target: { type: "exigences_ensemble", id },
      metadata: { nom: e.nom, edition: e.edition, fichier, empreinte, exigences: j.exigences.length, refus: j.refus.length },
      ip,
    });
    const l = (await tx.execute<LigneEnsemble & Record<string, unknown>>(sql`SELECT id, nom, edition, source, fichier_nom, taille, empreinte, importe_le, exigences FROM sandbox_exigences_ensembles WHERE id = ${id}`)).rows[0]!;
    return { ok: true as const, ensemble: versEnsemble(l), refus: j.refus };
  });
}

/** Ensembles rangés (résumé), les plus récents d'abord. */
export async function listerEnsembles(): Promise<readonly EnsembleRange[]> {
  const r = await pool.query<LigneEnsemble>("SELECT id, nom, edition, source, fichier_nom, taille, empreinte, importe_le, exigences FROM sandbox_exigences_ensembles ORDER BY importe_le DESC, id LIMIT 500");
  return r.rows.map(versEnsemble);
}

/** Le fichier archivé d'un ensemble, octets en base 64 ; `null` s'il n'existe pas. */
export async function lireFichierEnsemble(id: string): Promise<(EnsembleRange & { readonly contenu: string }) | null> {
  const r = await pool.query<LigneEnsemble & { contenu: Buffer }>("SELECT id, nom, edition, source, fichier_nom, taille, empreinte, importe_le, exigences, contenu FROM sandbox_exigences_ensembles WHERE id = $1", [id]);
  const l = r.rows[0];
  return l ? { ...versEnsemble(l), contenu: l.contenu.toString("base64") } : null;
}

/** Ensembles complets pour la Planche, relus avec les règles du modèle (un ensemble mal formé n'est jamais rendu). */
export async function lireEnsembles(): Promise<readonly EnsembleExigences[]> {
  const r = await pool.query<{ nom: string; edition: string; source: string; exigences: unknown }>("SELECT nom, edition, source, exigences FROM sandbox_exigences_ensembles ORDER BY nom, edition LIMIT 500");
  return r.rows.map((l) => lireEnsembleExigences(l)).filter((x): x is EnsembleExigences => x !== null);
}
