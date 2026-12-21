/**
 * Dépôt des fournisseurs de fonds de carte (T11-1, migration 0121). Les secrets sont scellés ici (`secret-box` v2, lien
 * de la ligne) avant toute écriture, et ne sont ouverts que par `ouvrirSecret`, appelé au moment d'un appel au
 * fournisseur. Aucune fonction de lecture de liste ne lit la colonne `scelle`.
 */
import { sql } from "drizzle-orm";
import type { db } from "../../db/client.js";
import { ouvrir, sceller } from "../security/secret-box.js";
import { lienSecret, type ConditionsFournisseur, type LigneFournisseur, type MetaSecret, type NatureSecret, type SaisieFournisseur, type StyleCarte } from "./modele.js";

export type Ex = Pick<typeof db, "execute">;

interface Brute {
  id: string; nom: string; type: LigneFournisseur["type"]; mode: LigneFournisseur["mode"]; actif: boolean;
  styles: StyleCarte[]; attribution: string; zoom_max: number | null; conditions: ConditionsFournisseur;
  revision: number; cree_le: Date | string; modifie_le: Date | string;
}

const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());
const ligne = (b: Brute): LigneFournisseur => ({
  id: b.id, nom: b.nom, type: b.type, mode: b.mode, actif: b.actif, styles: b.styles, attribution: b.attribution,
  zoomMax: b.zoom_max, conditions: b.conditions, revision: b.revision, creeLe: iso(b.cree_le), modifieLe: iso(b.modifie_le),
});
const COLONNES = sql.raw("id, nom, type, mode, actif, styles, attribution, zoom_max, conditions, revision, cree_le, modifie_le");

export async function lireFournisseursCarte(ex: Ex): Promise<{ ligne: LigneFournisseur; secrets: MetaSecret[] }[]> {
  const lignes = (await ex.execute(sql`SELECT ${COLONNES} FROM fournisseurs_carte ORDER BY id`)).rows as unknown as Brute[];
  const metas = (await ex.execute(sql`SELECT fournisseur_id, nature, pose_le FROM fournisseurs_carte_secrets`)).rows as unknown as { fournisseur_id: string; nature: NatureSecret; pose_le: Date | string }[];
  return lignes.map((b) => ({
    ligne: ligne(b),
    secrets: metas.filter((m) => m.fournisseur_id === b.id).map((m) => ({ nature: m.nature, poseLe: iso(m.pose_le) })),
  }));
}

export async function lireFournisseurCarte(ex: Ex, id: string, verrou = false): Promise<{ ligne: LigneFournisseur; secrets: MetaSecret[] } | null> {
  const r = (await ex.execute(sql`SELECT ${COLONNES} FROM fournisseurs_carte WHERE id = ${id} ${verrou ? sql`FOR UPDATE` : sql``}`)).rows as unknown as Brute[];
  if (!r[0]) return null;
  const metas = (await ex.execute(sql`SELECT nature, pose_le FROM fournisseurs_carte_secrets WHERE fournisseur_id = ${id}`)).rows as unknown as { nature: NatureSecret; pose_le: Date | string }[];
  return { ligne: ligne(r[0]), secrets: metas.map((m) => ({ nature: m.nature, poseLe: iso(m.pose_le) })) };
}

/** Création ; `false` si l'identifiant existe déjà. */
export async function creerFournisseurCarte(ex: Ex, s: SaisieFournisseur, par: string): Promise<boolean> {
  const r = await ex.execute(sql`
    INSERT INTO fournisseurs_carte (id, nom, type, mode, actif, styles, attribution, zoom_max, conditions, revision, cree_par, modifie_par)
    VALUES (${s.id}, ${s.nom}, ${s.type}, ${s.mode}, ${s.actif}, ${JSON.stringify(s.styles)}::jsonb, ${s.attribution}, ${s.zoomMax},
            ${JSON.stringify(s.conditions)}::jsonb, 1, ${par}, ${par})
    ON CONFLICT (id) DO NOTHING RETURNING id`);
  return r.rows.length === 1;
}

/** Remplacement à révision attendue ; renvoie la nouvelle révision, ou null si la révision est périmée ou l'id absent. */
export async function remplacerFournisseurCarte(ex: Ex, s: SaisieFournisseur, revision: number, par: string): Promise<number | null> {
  const r = await ex.execute(sql`
    UPDATE fournisseurs_carte SET nom = ${s.nom}, type = ${s.type}, mode = ${s.mode}, actif = ${s.actif},
      styles = ${JSON.stringify(s.styles)}::jsonb, attribution = ${s.attribution}, zoom_max = ${s.zoomMax},
      conditions = ${JSON.stringify(s.conditions)}::jsonb, revision = revision + 1, modifie_par = ${par}, modifie_le = now()
    WHERE id = ${s.id} AND revision = ${revision} RETURNING revision`);
  return (r.rows[0] as { revision?: number } | undefined)?.revision ?? null;
}

export async function supprimerFournisseurCarte(ex: Ex, id: string): Promise<boolean> {
  return (await ex.execute(sql`DELETE FROM fournisseurs_carte WHERE id = ${id} RETURNING id`)).rows.length === 1;
}

/** Pose ou remplace un secret, scellé avant l'écriture (lève `EncryptionUnavailable` sans clé de chiffrement). */
export async function poserSecret(ex: Ex, id: string, nature: NatureSecret, valeur: string, par: string): Promise<void> {
  const scelle = sceller(valeur, lienSecret(id, nature));
  await ex.execute(sql`
    INSERT INTO fournisseurs_carte_secrets (fournisseur_id, nature, scelle, pose_par) VALUES (${id}, ${nature}, ${scelle}, ${par})
    ON CONFLICT (fournisseur_id, nature) DO UPDATE SET scelle = EXCLUDED.scelle, pose_par = EXCLUDED.pose_par, pose_le = now()`);
}

export async function retirerSecret(ex: Ex, id: string, nature: NatureSecret): Promise<boolean> {
  return (await ex.execute(sql`DELETE FROM fournisseurs_carte_secrets WHERE fournisseur_id = ${id} AND nature = ${nature} RETURNING nature`)).rows.length === 1;
}

/** Valeur d'un secret, pour un appel au fournisseur seulement ; null s'il n'est pas posé. Ne quitte pas l'appelant. */
export async function ouvrirSecret(ex: Ex, id: string, nature: NatureSecret): Promise<string | null> {
  const r = (await ex.execute(sql`SELECT scelle FROM fournisseurs_carte_secrets WHERE fournisseur_id = ${id} AND nature = ${nature}`)).rows as unknown as { scelle: string }[];
  return r[0] ? ouvrir(r[0].scelle, lienSecret(id, nature)) : null;
}
