/**
 * Textures des matières de la Planche (F12 « Matières, textures », lot 5c, repris de #699 ; maquette F12.4 validée par Roch le 5.12.2026).
 *
 * - L'original reçu est rangé tel quel, une fois par empreinte SHA-256 (`sandbox_textures`, base ou stockage objet selon
 *   BD-9.1). Son type et sa taille en pixels sont lus dans les octets, jamais d'après l'en-tête HTTP ; au-delà de
 *   8 192 px de côté ou de 32 Mo, il est refusé : Fadi ne le retouche pas.
 * - Ses dérivés (vignette, 1K, 2K, 4K ; WebP et KTX2) sont des tâches du Compute Engine (`TacheDerive` du modèle) : une
 *   ligne « a-produire » par niveau et par format, créée avec l'original. Un producteur (le Compute Engine, ou en repli
 *   le navigateur de la personne qui a déposé l'original) dépose le fichier ; il est contrôlé (format, dimensions
 *   attendues) avant de passer « pret » et d'être servi.
 * - La Planche cite l'image par son empreinte : la connaître suffit pour la lire (adressage par le contenu).
 */
import {
  BORNES_ORIGINAL_TEXTURE,
  FORMATS_DERIVES,
  MIME_DERIVE,
  NIVEAUX_DERIVES,
  tachesDerives,
  type FormatDerive,
  type NiveauDerive,
  type TacheDerive,
  type TypeOriginalTexture,
} from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { rangerFichier, sha256Hex, type LigneFichier } from "./stockage-objet/index.js";
import { EMPREINTE_TEXTURE, lireEnteteDerive, lireEnteteImage, nomValide } from "./sandbox-textures-entetes.js";

export { EMPREINTE_TEXTURE, PRODUCTEUR } from "./sandbox-textures-entetes.js";

export interface DeriveTexture {
  readonly niveau: NiveauDerive;
  readonly format: FormatDerive;
  readonly largeur: number;
  readonly hauteur: number;
  readonly etat: "a-produire" | "pret";
  readonly producteur: string | null;
  readonly taille: number | null;
}

export interface TextureRangee {
  readonly empreinte: string;
  readonly nom: string;
  readonly type: TypeOriginalTexture;
  readonly taille: number;
  readonly pixels: { readonly largeur: number; readonly hauteur: number };
  readonly deposeLe: string;
  readonly derives: readonly DeriveTexture[];
}

export type RefusTexture = { readonly refus: "type" | "pixels" | "nom"; readonly message: string };

/** Range un original (s'il n'est pas déjà là) et ses tâches de dérivés ; rend la texture rangée et si elle est nouvelle. */
export async function deposerOriginal(octets: Buffer, nom: string, compte: string): Promise<RefusTexture | { readonly texture: TextureRangee; readonly nouvelle: boolean }> {
  const entete = lireEnteteImage(octets);
  if (!entete) return { refus: "type", message: "Image PNG, JPEG ou WebP attendue." };
  if (!(entete.largeur >= 1 && entete.hauteur >= 1 && entete.largeur <= BORNES_ORIGINAL_TEXTURE.cote && entete.hauteur <= BORNES_ORIGINAL_TEXTURE.cote))
    return { refus: "pixels", message: `Image de ${entete.largeur} × ${entete.hauteur} px : ${BORNES_ORIGINAL_TEXTURE.cote} px de côté au plus. Réduisez-la avant l'import ; Fadi ne la modifie pas à votre place.` };
  if (!nomValide(nom)) return { refus: "nom", message: "Nom de fichier : 1 à 120 caractères, sans chemin." };
  const empreinte = sha256Hex(octets);
  const deja = await lireTextureRangee(empreinte);
  if (deja) return { texture: deja, nouvelle: false };
  const colonnes = await rangerFichier("sandbox_textures", octets, entete.mime);
  const client = await pool.connect();
  let nouvelle: boolean;
  try {
    await client.query("BEGIN");
    const insere = await client.query(
      `INSERT INTO sandbox_textures (id, nom, mime, size, largeur_px, hauteur_px, content, objet_cle, depose_par) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [empreinte, nom, entete.mime, octets.length, entete.largeur, entete.hauteur, colonnes.content, colonnes.objetCle, compte],
    );
    if (insere.rowCount === 1)
      for (const t of tachesDerives(empreinte, { largeur: entete.largeur, hauteur: entete.hauteur }))
        await client.query(
          `INSERT INTO sandbox_textures_derives (id, texture_id, niveau, format, largeur_px, hauteur_px, mime) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
          [`${empreinte}:${t.niveau}:${t.format}`, empreinte, t.niveau, t.format, t.largeur, t.hauteur, MIME_DERIVE[t.format]],
        );
    await client.query("COMMIT");
    nouvelle = insere.rowCount === 1;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  // Relecture après avoir rendu la connexion : avec un pool d'une connexion (ou des dépôts simultanés), relire en la
  // gardant attendrait une connexion qui ne se libère jamais.
  return { texture: (await lireTextureRangee(empreinte))!, nouvelle };
}

const ORDRE_NIVEAUX: readonly string[] = NIVEAUX_DERIVES.map((n) => n.id);

/** Texture rangée avec l'état de ses dérivés ; `null` si l'empreinte est inconnue. */
export async function lireTextureRangee(empreinte: string): Promise<TextureRangee | null> {
  if (!EMPREINTE_TEXTURE.test(empreinte)) return null;
  const t = await pool.query<{ id: string; nom: string; mime: TypeOriginalTexture; size: number; largeur_px: number; hauteur_px: number; depose_le: Date }>(
    `SELECT id, nom, mime, size, largeur_px, hauteur_px, depose_le FROM sandbox_textures WHERE id = $1`, [empreinte]);
  const l = t.rows[0];
  if (!l) return null;
  const d = await pool.query<{ niveau: NiveauDerive; format: FormatDerive; largeur_px: number; hauteur_px: number; etat: "a-produire" | "pret"; producteur: string | null; size: number | null }>(
    `SELECT niveau, format, largeur_px, hauteur_px, etat, producteur, size FROM sandbox_textures_derives WHERE texture_id = $1`, [empreinte]);
  const derives = d.rows
    .map((r) => ({ niveau: r.niveau, format: r.format, largeur: r.largeur_px, hauteur: r.hauteur_px, etat: r.etat, producteur: r.producteur, taille: r.size }))
    .sort((a, b) => ORDRE_NIVEAUX.indexOf(a.niveau) - ORDRE_NIVEAUX.indexOf(b.niveau) || FORMATS_DERIVES.indexOf(a.format) - FORMATS_DERIVES.indexOf(b.format));
  return { empreinte: l.id, nom: l.nom, type: l.mime, taille: Number(l.size), pixels: { largeur: l.largeur_px, hauteur: l.hauteur_px }, deposeLe: l.depose_le.toISOString(), derives };
}

/** Ligne d'un fichier à servir (original ou dérivé prêt), avec son empreinte et sa taille pour le contrôle en route. */
export async function ligneOriginal(empreinte: string): Promise<(LigneFichier & { readonly mime: string; readonly taille: number; readonly sha256: string }) | null> {
  if (!EMPREINTE_TEXTURE.test(empreinte)) return null;
  const r = await pool.query<{ content: Buffer | null; objet_cle: string | null; mime: string; size: number }>(`SELECT content, objet_cle, mime, size FROM sandbox_textures WHERE id = $1`, [empreinte]);
  const l = r.rows[0];
  return l ? { content: l.content, objetCle: l.objet_cle, mime: l.mime, taille: Number(l.size), sha256: empreinte } : null;
}

export async function ligneDerive(empreinte: string, niveau: string, format: string): Promise<(LigneFichier & { readonly mime: string; readonly taille: number; readonly sha256: string }) | null> {
  if (!EMPREINTE_TEXTURE.test(empreinte)) return null;
  const r = await pool.query<{ content: Buffer | null; objet_cle: string | null; mime: string; size: number; empreinte: string }>(
    `SELECT content, objet_cle, mime, size, empreinte FROM sandbox_textures_derives WHERE id = $1 AND etat = 'pret'`, [`${empreinte}:${niveau}:${format}`]);
  const l = r.rows[0];
  return l ? { content: l.content, objetCle: l.objet_cle, mime: l.mime, taille: Number(l.size), sha256: l.empreinte } : null;
}

export type RefusDerive = { readonly refus: "inconnu" | "interdit" | "format" | "dimensions"; readonly message: string };

/**
 * Dépose le fichier d'une tâche de dérivé. Seul le compte qui a déposé l'original (producteur de repli, navigateur) ou un
 * administrateur de la plateforme (Compute Engine) dépose. Le fichier doit être du format de la tâche et à ses
 * dimensions exactes ; un dérivé déjà prêt n'est pas remplacé (idempotent).
 */
export async function deposerDerive(empreinte: string, niveau: string, format: string, octets: Buffer, producteur: string, compte: { readonly id: string; readonly admin: boolean }): Promise<RefusDerive | { readonly etat: "pret"; readonly deja: boolean }> {
  const r = await pool.query<{ depose_par: string; largeur_px: number; hauteur_px: number; etat: string }>(
    `SELECT t.depose_par, d.largeur_px, d.hauteur_px, d.etat FROM sandbox_textures_derives d JOIN sandbox_textures t ON t.id = d.texture_id WHERE d.id = $1`,
    [`${empreinte}:${niveau}:${format}`],
  );
  const l = r.rows[0];
  if (!l) return { refus: "inconnu", message: "Aucune tâche de dérivé pour cette image, ce niveau et ce format." };
  if (!compte.admin && l.depose_par !== compte.id) return { refus: "interdit", message: "Seul le compte qui a déposé l'image, ou le Compute Engine, produit ses dérivés." };
  if (l.etat === "pret") return { etat: "pret", deja: true };
  const e = lireEnteteDerive(octets);
  if (!e || e.format !== format) return { refus: "format", message: `Fichier ${format === "ktx2" ? "KTX2" : "WebP"} attendu.` };
  if (e.largeur !== l.largeur_px || e.hauteur !== l.hauteur_px) return { refus: "dimensions", message: `Dérivé de ${l.largeur_px} × ${l.hauteur_px} px attendu, ${e.largeur} × ${e.hauteur} px reçu.` };
  const c = await rangerFichier("sandbox_textures_derives", octets, MIME_DERIVE[format as FormatDerive]);
  const maj = await pool.query(
    `UPDATE sandbox_textures_derives SET etat = 'pret', producteur = $2, size = $3, empreinte = $4, content = $5, objet_cle = $6, maj_le = now() WHERE id = $1 AND etat = 'a-produire'`,
    [`${empreinte}:${niveau}:${format}`, producteur, octets.length, c.sha256, c.content, c.objetCle],
  );
  return { etat: "pret", deja: maj.rowCount !== 1 };
}

/** Tâches de dérivés en attente (les plus anciennes d'abord), au contrat `TacheDerive`, pour le Compute Engine. */
export async function tachesEnAttente(o: { readonly format?: FormatDerive | undefined; readonly limite: number }): Promise<readonly TacheDerive[]> {
  const r = await pool.query<{ texture_id: string; niveau: NiveauDerive; format: FormatDerive; largeur_px: number; hauteur_px: number }>(
    `SELECT texture_id, niveau, format, largeur_px, hauteur_px FROM sandbox_textures_derives WHERE etat = 'a-produire' AND ($1::text IS NULL OR format = $1) ORDER BY maj_le, id LIMIT $2`,
    [o.format ?? null, Math.max(1, Math.min(500, o.limite))],
  );
  return r.rows.map((x) => ({ methode: "texture.derive", version: 1, image: x.texture_id, niveau: x.niveau, format: x.format, largeur: x.largeur_px, hauteur: x.hauteur_px }));
}
