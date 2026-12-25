/**
 * Bibliothèque de matières de la Planche (famille F12, lot 2 ; validation #93 du 4.12.2026) : lecture et import.
 * Interface ≠ base de données : les matières vivent en base (`sandbox_bibliotheque_matieres`), chacune avec sa version,
 * sa source et le fichier d'où elle vient, archivé tel quel (`sandbox_bibliotheque_fichiers`, table commune avec la
 * bibliothèque d'éléments). Le serveur lit le fichier avec les règles du modèle de la Planche (`lireFichierMatieres`) et
 * relit chaque matière rangée (`lireMatiereBibliotheque`) avant de la rendre : une ligne qui ne les passe pas n'est
 * jamais rendue.
 *
 * (F12, lot 5a ; validation 111 du 5.12.2026) Une matière peut porter une texture : l'image choisie avec le fichier,
 * archivée telle quelle dans `sandbox_bibliotheque_fichiers` (une fois par empreinte), sa taille réelle et sa licence
 * rangées dans `sandbox_bibliotheque_matieres_textures`. L'image se lit par son empreinte, seulement si une texture
 * l'emploie (`lireImageTexture`).
 *
 * (FAB-176) Rugosité, relief, creux et jour de lecture à la source : `sandbox_bibliotheque_matieres_surfaces` et ses
 * images (`…_surfaces_images`), archivées et servies comme celles des textures.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { associerImages, IMAGES_SURFACE, lireFichierMatieres, lireMatiereBibliotheque, matieresAJour, type CleImageBibliotheque, type ImageRecue, type ImageSurface, type MatiereBibliotheque, type RefusLigneMatiere, type TypeImageTexture } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { audit } from "./audit.js";
import { newId } from "./ids.js";

interface LigneMatiere {
  id: string;
  version: number;
  nom: string;
  categorie: string;
  couleur: string;
  opacite: number | null;
  epaisseur: number | null;
  source: string;
  /** (F12, lot 5a) Texture jointe ; toutes nulles pour une matière unie. */
  t_empreinte?: string | null;
  t_largeur?: number | null;
  t_hauteur?: number | null;
  t_licence?: string | null;
  t_auteur?: string | null;
  t_largeur_px?: number | null;
  t_hauteur_px?: number | null;
  t_type?: string | null;
  /** (FAB-176) Surface de la matière ; absente ou nulle = non évaluée. */
  surface?: { readonly rugosite: number | null; readonly sensRelief: string | null; readonly lueLe: string | null; readonly images: Readonly<Record<string, ImageSurface>> | null } | null;
}

/** Rôle en base de chaque image de surface. */
const ROLES: Readonly<Record<CleImageBibliotheque, string>> = { imageRugosite: "rugosite", imageRelief: "relief", imageCreux: "creux" };

/** Champs de la surface, tels que le modèle les relit. */
function versSurface(s: LigneMatiere["surface"]): Record<string, unknown> {
  if (!s) return {};
  const surface = {
    ...(s.rugosite !== null ? { rugosite: s.rugosite } : {}),
    ...(s.sensRelief !== null ? { sensRelief: s.sensRelief } : {}),
    ...Object.fromEntries(IMAGES_SURFACE.flatMap((k) => (s.images?.[ROLES[k]] ? [[k, s.images[ROLES[k]]]] : []))),
  };
  return { ...(Object.keys(surface).length ? { surface } : {}), ...(s.lueLe !== null ? { lueLe: s.lueLe } : {}) };
}

const versMatiere = (l: LigneMatiere): MatiereBibliotheque | null =>
  lireMatiereBibliotheque({
    id: l.id,
    version: l.version,
    nom: l.nom,
    categorie: l.categorie,
    couleur: l.couleur,
    ...(l.opacite !== null ? { opacite: Number(l.opacite) } : {}),
    ...(l.epaisseur !== null ? { epaisseur: Number(l.epaisseur) } : {}),
    source: l.source,
    ...(l.t_empreinte
      ? {
          texture: {
            empreinte: l.t_empreinte,
            largeur: Number(l.t_largeur),
            hauteur: Number(l.t_hauteur),
            licence: l.t_licence,
            ...(l.t_auteur !== null && l.t_auteur !== undefined ? { auteur: l.t_auteur } : {}),
            largeurPx: Number(l.t_largeur_px),
            hauteurPx: Number(l.t_hauteur_px),
            type: l.t_type,
          },
        }
      : {}),
    ...versSurface(l.surface),
  });

/** Colonnes de la texture jointe (alias `t` pour la texture, `ti` pour son image archivée). */
const COLONNES_TEXTURE = `ti.empreinte AS t_empreinte, t.largeur AS t_largeur, t.hauteur AS t_hauteur, t.licence AS t_licence, t.auteur AS t_auteur,
       t.largeur_px AS t_largeur_px, t.hauteur_px AS t_hauteur_px, t.type AS t_type,
            (SELECT jsonb_build_object('rugosite', s.rugosite, 'sensRelief', s.sens_relief, 'lueLe', to_char(s.lue_le, 'YYYY-MM-DD'), 'images',
              (SELECT jsonb_object_agg(i.role, jsonb_build_object('empreinte', fi.empreinte, 'largeurPx', i.largeur_px, 'hauteurPx', i.hauteur_px, 'type', i.type))
                 FROM sandbox_bibliotheque_matieres_surfaces_images i JOIN sandbox_bibliotheque_fichiers fi ON fi.id = i.image_id
                WHERE i.id = s.id AND i.version = s.version))
              FROM sandbox_bibliotheque_matieres_surfaces s WHERE s.id = m.id AND s.version = m.version) AS surface`;
const JOINTURE_TEXTURE = `LEFT JOIN sandbox_bibliotheque_matieres_textures t ON t.id = m.id AND t.version = m.version
       LEFT JOIN sandbox_bibliotheque_fichiers ti ON ti.id = t.image_id`;

export type MatiereLue = MatiereBibliotheque & { readonly fichier: { readonly id: string; readonly nom: string; readonly importeLe: string } };

/** Matières à jour (version la plus haute de chaque identifiant), avec leur fichier d'origine. */
export async function lireBibliothequeMatieres(): Promise<readonly MatiereLue[]> {
  const r = await pool.query<LigneMatiere & { fichier_id: string; fichier_nom: string; importe_le: Date }>(
    `SELECT m.id, m.version, m.nom, m.categorie, m.couleur, m.opacite, m.epaisseur, m.source, m.fichier_id, f.nom AS fichier_nom, f.importe_le,
            ${COLONNES_TEXTURE}
       FROM sandbox_bibliotheque_matieres m JOIN sandbox_bibliotheque_fichiers f ON f.id = m.fichier_id
       ${JOINTURE_TEXTURE}`,
  );
  const fichiers = new Map<string, { id: string; nom: string; importeLe: string }>();
  const lus: MatiereBibliotheque[] = [];
  for (const l of r.rows) {
    const x = versMatiere(l);
    if (!x) continue;
    lus.push(x);
    fichiers.set(`${x.id}@${x.version}`, { id: l.fichier_id, nom: l.fichier_nom, importeLe: l.importe_le.toISOString() });
  }
  return matieresAJour(lus).map((x) => ({ ...x, fichier: fichiers.get(`${x.id}@${x.version}`)! }));
}

/** Refus d'une matière déjà rangée à la même version avec d'autres valeurs : une version rangée ne change jamais. */
export interface RefusVersionMatiere {
  readonly id: string;
  readonly version: number;
  readonly motif: "version-existante";
}

export type JugementImportMatieres =
  | { readonly ok: true; readonly nouvelles: readonly MatiereBibliotheque[]; readonly deja: readonly MatiereBibliotheque[]; readonly refus: readonly RefusLigneMatiere[]; readonly versions: readonly RefusVersionMatiere[]; readonly images: readonly ImageRecue[]; readonly servies: readonly ImageRecue[] }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes" | "aucune-matiere"; readonly detail: string };

const memesValeurs = (a: MatiereBibliotheque, b: MatiereBibliotheque): boolean =>
  a.nom === b.nom && a.categorie === b.categorie && a.couleur === b.couleur && a.opacite === b.opacite && a.epaisseur === b.epaisseur && a.source === b.source && a.lueLe === b.lueLe && memeTexture(a, b) && memeSurface(a, b);

/** Même texture (ou aucune des deux), champ par champ. */
function memeTexture(a: MatiereBibliotheque, b: MatiereBibliotheque): boolean {
  if (!a.texture || !b.texture) return !a.texture && !b.texture;
  const x = a.texture, y = b.texture;
  return x.empreinte === y.empreinte && x.largeur === y.largeur && x.hauteur === y.hauteur && x.licence === y.licence && x.auteur === y.auteur && x.largeurPx === y.largeurPx && x.hauteurPx === y.hauteurPx && x.type === y.type;
}

/** Même rugosité et même relief, champ par champ. */
function memeSurface(a: MatiereBibliotheque, b: MatiereBibliotheque): boolean {
  const x = a.surface, y = b.surface;
  return x?.rugosite === y?.rugosite && x?.sensRelief === y?.sensRelief && IMAGES_SURFACE.every((k) => x?.[k]?.empreinte === y?.[k]?.empreinte);
}

/** Empreintes des images d'une matière : couleur, rugosité, relief et creux. */
const empreintesDe = (x: MatiereBibliotheque): string[] => [x.texture, ...IMAGES_SURFACE.map((k) => x.surface?.[k])].flatMap((i) => (i ? [i.empreinte] : []));

type LireRanges = (cles: readonly { readonly id: string; readonly version: number }[]) => Promise<readonly LigneMatiere[]>;
const requeteRanges = (cles: readonly { readonly id: string; readonly version: number }[]) =>
  // Mêmes colonnes et jointure que COLONNES_TEXTURE / JOINTURE_TEXTURE, écrites en clair (aucun sql.raw, garde BD-2.5).
  sql`SELECT m.id, m.version, m.nom, m.categorie, m.couleur, m.opacite, m.epaisseur, m.source,
            ti.empreinte AS t_empreinte, t.largeur AS t_largeur, t.hauteur AS t_hauteur, t.licence AS t_licence, t.auteur AS t_auteur,
            t.largeur_px AS t_largeur_px, t.hauteur_px AS t_hauteur_px, t.type AS t_type,
            (SELECT jsonb_build_object('rugosite', s.rugosite, 'sensRelief', s.sens_relief, 'lueLe', to_char(s.lue_le, 'YYYY-MM-DD'), 'images',
              (SELECT jsonb_object_agg(i.role, jsonb_build_object('empreinte', fi.empreinte, 'largeurPx', i.largeur_px, 'hauteurPx', i.hauteur_px, 'type', i.type))
                 FROM sandbox_bibliotheque_matieres_surfaces_images i JOIN sandbox_bibliotheque_fichiers fi ON fi.id = i.image_id
                WHERE i.id = s.id AND i.version = s.version))
              FROM sandbox_bibliotheque_matieres_surfaces s WHERE s.id = m.id AND s.version = m.version) AS surface
       FROM sandbox_bibliotheque_matieres m
       LEFT JOIN sandbox_bibliotheque_matieres_textures t ON t.id = m.id AND t.version = m.version
       LEFT JOIN sandbox_bibliotheque_fichiers ti ON ti.id = t.image_id
       WHERE (m.id, m.version) IN (SELECT x->>'id', (x->>'version')::int FROM jsonb_array_elements(${JSON.stringify(cles)}::jsonb) x)`;
const rangesHorsTransaction: LireRanges = async (cles) => (await db.execute<LigneMatiere & Record<string, unknown>>(requeteRanges(cles))).rows;

/**
 * Juge un fichier contre la base : nouvelles, déjà rangées à l'identique, lignes refusées, versions déjà prises.
 * (F12, lot 5a) Les images reçues avec le fichier sont jointes aux lignes qui les nomment ; `images` = celles employées.
 */
export async function jugerFichierMatieres(texte: string, images: readonly ImageRecue[] = [], lireRanges: LireRanges = rangesHorsTransaction): Promise<JugementImportMatieres> {
  const brut = lireFichierMatieres(texte);
  if (!brut.ok) return brut;
  const lu = associerImages(brut, images);
  const nouvelles: MatiereBibliotheque[] = [];
  const deja: MatiereBibliotheque[] = [];
  const versions: RefusVersionMatiere[] = [];
  if (lu.matieres.length) {
    const lignes = await lireRanges(lu.matieres.map((x) => ({ id: x.id, version: x.version })));
    const ranges = new Map<string, MatiereBibliotheque | null>(lignes.map((l) => [`${l.id}@${l.version}`, versMatiere(l)] as const));
    for (const x of lu.matieres) {
      const cle = `${x.id}@${x.version}`;
      if (!ranges.has(cle)) nouvelles.push(x);
      else {
        const y = ranges.get(cle);
        if (y && memesValeurs(y, x)) deja.push(x);
        else versions.push({ id: x.id, version: x.version, motif: "version-existante" });
      }
    }
  }
  if (!nouvelles.length && !deja.length) return { ok: false, erreur: "aucune-matiere", detail: "aucune ligne valable dans le fichier" };
  const employees = new Set(nouvelles.flatMap(empreintesDe));
  // (F12, lot 5c) Images servies par `/sandbox/textures` : celles des matières nouvelles et déjà rangées.
  const servies = new Set([...nouvelles, ...deja].flatMap(empreintesDe));
  return { ok: true, nouvelles, deja, refus: lu.refus, versions, images: lu.images.filter((x) => employees.has(x.empreinte)), servies: lu.images.filter((x) => servies.has(x.empreinte)) };
}

export interface FichierMatieres {
  readonly id: string;
  readonly nom: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly matieres: number;
}

/**
 * Importe un fichier : le juge sous verrou (un import à la fois), archive ses octets tels quels (une seule fois par
 * empreinte), range les matières nouvelles et journalise. Les lignes refusées ne sont pas rangées ; elles sont rendues.
 */
export async function importerFichierMatieres(compte: string, nom: string, octets: Buffer, ip: string | null, images: readonly ImageRecue[] = []): Promise<(JugementImportMatieres & { ok: false }) | { readonly ok: true; readonly fichier: FichierMatieres; readonly ajoutees: number; readonly deja: number; readonly refus: readonly RefusLigneMatiere[]; readonly versions: readonly RefusVersionMatiere[]; readonly servies: readonly ImageRecue[] }> {
  const texte = new TextDecoder("utf-8").decode(octets);
  const empreinte = createHash("sha256").update(octets).digest("hex");
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE sandbox_bibliotheque_matieres IN SHARE ROW EXCLUSIVE MODE`);
    const jugement = await jugerFichierMatieres(texte, images, async (cles) => (await tx.execute<LigneMatiere & Record<string, unknown>>(requeteRanges(cles))).rows);
    if (!jugement.ok) return jugement;
    const insere = await tx.execute<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date }>(
      sql`INSERT INTO sandbox_bibliotheque_fichiers (id, nom, taille, empreinte, contenu, importe_par)
          VALUES (${newId("sbxbib")}, ${nom}, ${octets.length}, ${empreinte}, ${octets}, ${compte})
          ON CONFLICT (empreinte) DO NOTHING RETURNING id, nom, taille, empreinte, importe_le`,
    );
    const ligne = insere.rows[0] ?? (await tx.execute<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date }>(sql`SELECT id, nom, taille, empreinte, importe_le FROM sandbox_bibliotheque_fichiers WHERE empreinte = ${empreinte}`)).rows[0]!;
    // (F12, lot 5a) Chaque image employée est archivée telle quelle, une seule fois par empreinte.
    const imagesArchivees = new Map<string, string>();
    for (const img of jugement.images) {
      const r = await tx.execute<{ id: string }>(
        sql`INSERT INTO sandbox_bibliotheque_fichiers (id, nom, taille, empreinte, contenu, importe_par)
            VALUES (${newId("sbxbib")}, ${img.nom}, ${img.octets.length}, ${img.empreinte}, ${Buffer.from(img.octets)}, ${compte})
            ON CONFLICT (empreinte) DO NOTHING RETURNING id`,
      );
      imagesArchivees.set(img.empreinte, r.rows[0]?.id ?? (await tx.execute<{ id: string }>(sql`SELECT id FROM sandbox_bibliotheque_fichiers WHERE empreinte = ${img.empreinte}`)).rows[0]!.id);
    }
    for (const x of jugement.nouvelles) {
      await tx.execute(
        sql`INSERT INTO sandbox_bibliotheque_matieres (id, version, nom, categorie, couleur, opacite, epaisseur, source, fichier_id)
            VALUES (${x.id}, ${x.version}, ${x.nom}, ${x.categorie}, ${x.couleur}, ${x.opacite ?? null}, ${x.epaisseur ?? null}, ${x.source}, ${ligne.id})`,
      );
      const t = x.texture;
      if (t) {
        await tx.execute(
          sql`INSERT INTO sandbox_bibliotheque_matieres_textures (id, version, image_id, largeur, hauteur, licence, auteur, largeur_px, hauteur_px, type)
              VALUES (${x.id}, ${x.version}, ${imagesArchivees.get(t.empreinte)!}, ${t.largeur}, ${t.hauteur}, ${t.licence}, ${t.auteur ?? null}, ${t.largeurPx}, ${t.hauteurPx}, ${t.type})`,
        );
      }
      if (!x.surface && !x.lueLe) continue;
      await tx.execute(
        sql`INSERT INTO sandbox_bibliotheque_matieres_surfaces (id, version, rugosite, sens_relief, lue_le)
            VALUES (${x.id}, ${x.version}, ${x.surface?.rugosite ?? null}, ${x.surface?.sensRelief ?? null}, ${x.lueLe ?? null})`,
      );
      for (const k of IMAGES_SURFACE) {
        const i = x.surface?.[k];
        if (!i) continue;
        await tx.execute(
          sql`INSERT INTO sandbox_bibliotheque_matieres_surfaces_images (id, version, role, image_id, largeur_px, hauteur_px, type)
              VALUES (${x.id}, ${x.version}, ${ROLES[k]}, ${imagesArchivees.get(i.empreinte)!}, ${i.largeurPx}, ${i.hauteurPx}, ${i.type})`,
        );
      }
    }
    const total = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM sandbox_bibliotheque_matieres WHERE fichier_id = ${ligne.id}`);
    await audit(tx, {
      actorId: compte,
      action: "admin.bibliotheque_matieres.imported",
      target: { type: "bibliotheque_fichier", id: ligne.id },
      metadata: { nom, empreinte, images: jugement.images.length, ajoutees: jugement.nouvelles.length, deja: jugement.deja.length, refus: jugement.refus.length, versionsExistantes: jugement.versions.length },
      ip,
    });
    const importeLe = ligne.importe_le instanceof Date ? ligne.importe_le.toISOString() : new Date(ligne.importe_le).toISOString();
    return {
      ok: true as const,
      fichier: { id: ligne.id, nom: ligne.nom, taille: Number(ligne.taille), empreinte: ligne.empreinte, importeLe, matieres: Number(total.rows[0]!.n) },
      ajoutees: jugement.nouvelles.length,
      deja: jugement.deja.length,
      refus: jugement.refus,
      versions: jugement.versions,
      servies: jugement.servies,
    };
  });
}

/** Fichiers de matières importés, les plus récents d'abord, avec le nombre de matières qu'ils ont apportées. */
export async function listerFichiersMatieres(): Promise<readonly FichierMatieres[]> {
  const r = await pool.query<{ id: string; nom: string; taille: number; empreinte: string; importe_le: Date; n: number }>(
    `SELECT f.id, f.nom, f.taille, f.empreinte, f.importe_le, (SELECT count(*)::int FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id) AS n
       FROM sandbox_bibliotheque_fichiers f
      WHERE EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id)
      ORDER BY f.importe_le DESC, f.id LIMIT 500`,
  );
  return r.rows.map((l) => ({ id: l.id, nom: l.nom, taille: l.taille, empreinte: l.empreinte, importeLe: l.importe_le.toISOString(), matieres: l.n }));
}

/**
 * (F12, lot 5a) Image d'une texture, par son empreinte : seulement une image qu'une matière de la bibliothèque emploie
 * (un fichier CSV archivé n'est jamais rendu ici). `null` sinon.
 */
export async function lireImageTexture(empreinte: string): Promise<{ readonly contenu: Buffer; readonly type: TypeImageTexture } | null> {
  if (!/^[0-9a-f]{64}$/.test(empreinte)) return null;
  const r = await pool.query<{ contenu: Buffer; type: TypeImageTexture }>(
    `SELECT f.contenu, e.type FROM sandbox_bibliotheque_fichiers f
       JOIN LATERAL (SELECT t.type FROM sandbox_bibliotheque_matieres_textures t WHERE t.image_id = f.id
                     UNION ALL SELECT i.type FROM sandbox_bibliotheque_matieres_surfaces_images i WHERE i.image_id = f.id LIMIT 1) e ON true
      WHERE f.empreinte = $1`,
    [empreinte],
  );
  return r.rows[0] ?? null;
}
