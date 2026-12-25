/**
 * Contenus du projet : lectures et écritures du lien entre un projet et ce qu'un compte y rattache.
 *
 * Trois genres vivent dans `projets_contenus` (Planche, carte, présentation) ; le site de projet et l'étude économique
 * gardent leurs liens d'origine et ne sont ici que lus. Un contenu appartient à son auteur : chaque requête porte son
 * identité, et celle d'un auteur qui n'a plus accès au projet ne montre plus rien.
 */
import type { PoolClient, QueryResultRow } from "pg";
import { pool } from "../../db/client.js";
import { newId } from "../ids.js";

type Executeur = Pick<PoolClient, "query">;
async function requete<T extends QueryResultRow>(sql: string, valeurs: unknown[], ex: Executeur = pool): Promise<T[]> {
  return (await ex.query<T>(sql, valeurs)).rows;
}

export const GENRES_RATTACHABLES = ["planche", "carte", "presentation"] as const;
export type GenreRattachable = (typeof GENRES_RATTACHABLES)[number];
export type GenreContenu = GenreRattachable | "site" | "etude";

export interface LienContenu {
  readonly id: string;
  readonly projet: string;
  readonly auteur: string;
  readonly auteurNom: string;
  readonly genre: GenreRattachable;
  readonly cible: string;
  readonly montre: boolean;
  /** Retiré par le propriétaire du projet : plus un contenu du projet, seul son auteur le voit encore. */
  readonly detacheLe: Date | null;
}

/** Ce que l'auteur lit de son contenu ; `present` faux : supprimé, archivé ou retiré depuis le rattachement. */
export interface FicheContenu {
  readonly cible: string;
  readonly nom: string;
  readonly date: string;
  readonly nombre: number | null;
  readonly present: boolean;
}

interface LigneFiche extends QueryResultRow { cible: string; nom: string; date: Date; nombre: number | null; present: boolean }
const fiche = (l: LigneFiche): FicheContenu => ({ cible: l.cible, nom: l.nom, date: l.date.toISOString(), nombre: l.nombre, present: l.present });

/** Fiches des contenus d'un genre pour un compte ; `cibles` vide de sens (`null`) = tous ses contenus présents. */
export async function lireFiches(genre: GenreRattachable, auteur: string, cibles: readonly string[] | null): Promise<FicheContenu[]> {
  if (genre === "planche") {
    return (await requete<LigneFiche>(
      `SELECT id AS cible, nom, modifie_le AS date, NULL::int AS nombre, true AS present FROM sandbox_planches
        WHERE proprietaire_id = $1 AND ($2::text[] IS NULL OR id = ANY($2)) ORDER BY modifie_le DESC, id`, [auteur, cibles])).map(fiche);
  }
  if (genre === "carte") {
    return (await requete<LigneFiche>(
      `SELECT id AS cible, nom, modifie_le AS date, CASE WHEN jsonb_typeof(composition->'couches') = 'array' THEN jsonb_array_length(composition->'couches') END AS nombre, etat = 'active' AS present FROM geodata_cartes
        WHERE proprietaire_id = $1 AND ($2::text[] IS NOT NULL OR etat = 'active') AND ($2::text[] IS NULL OR id = ANY($2))
        ORDER BY modifie_le DESC, id LIMIT 500`, [auteur, cibles])).map(fiche);
  }
  return (await requete<LigneFiche>(
    `SELECT * FROM (
       SELECT jeton AS cible, nom, cree_le AS date, NULL::int AS nombre,
              revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date) AS present
         FROM sandbox_presentations WHERE proprietaire_id = $1 AND ($2::text[] IS NULL OR jeton = ANY($2))
     ) p WHERE present OR $2::text[] IS NOT NULL ORDER BY date DESC LIMIT 500`, [auteur, cibles])).map(fiche);
}

/**
 * Lien lu avec l'accès actuel de son auteur. Un auteur dont l'accès a pris fin ne montre plus rien ; invité de nouveau, il
 * retrouve ses liens privés : ce qu'il montrait avant (`montre_le` antérieur à sa participation en cours) reste caché
 * jusqu'à ce qu'il le montre encore.
 */
const LIEN = `SELECT c.id, c.projet_id AS projet, c.auteur_id AS auteur, coalesce(u.display_name, '') AS "auteurNom", c.genre, c.cible, c.detache_le AS "detacheLe",
         c.detache_le IS NULL AND c.montre_le IS NOT NULL AND (a.role = 'proprietaire' OR EXISTS (
           SELECT 1 FROM project_participations pp JOIN people pe ON pe.id = pp.person_id
            WHERE pp.project_id = c.projet_id AND pe.user_id = c.auteur_id AND pp.status = 'active' AND pp.created_at <= c.montre_le)) AS montre
    FROM projets_contenus c JOIN project_effective_access a ON a.project_id = c.projet_id AND a.user_id = c.auteur_id
    JOIN users u ON u.id = c.auteur_id
   WHERE c.projet_id = $1`;

/** Présentations qu'un auteur montre en ce moment aux membres d'au moins un projet, selon la même règle que `LIEN`. */
export async function presentationsMontrees(auteur: string): Promise<ReadonlySet<string>> {
  const r = await requete<{ cible: string } & QueryResultRow>(
    `SELECT DISTINCT c.cible FROM projets_contenus c
       JOIN project_effective_access a ON a.project_id = c.projet_id AND a.user_id = c.auteur_id
      WHERE c.auteur_id = $1 AND c.genre = 'presentation' AND c.detache_le IS NULL AND c.montre_le IS NOT NULL
        AND (a.role = 'proprietaire' OR EXISTS (
          SELECT 1 FROM project_participations pp JOIN people pe ON pe.id = pp.person_id
           WHERE pp.project_id = c.projet_id AND pe.user_id = c.auteur_id AND pp.status = 'active' AND pp.created_at <= c.montre_le))`, [auteur]);
  return new Set(r.map((l) => l.cible));
}

/** Liens du projet dont l'auteur a encore accès au projet, ceux que le propriétaire a détachés compris. */
export const listerLiens = (projet: string) => requete<LienContenu & QueryResultRow>(LIEN + " ORDER BY c.rattache_le, c.id", [projet]);

export async function lireLien(projet: string, id: string): Promise<LienContenu | null> {
  return (await requete<LienContenu & QueryResultRow>(LIEN + " AND c.id = $2", [projet, id]))[0] ?? null;
}

/** Rattache, privé ; un contenu que le propriétaire avait détaché redevient un contenu privé du projet. */
export async function rattacher(projet: string, auteur: string, genre: GenreRattachable, cible: string): Promise<void> {
  await pool.query(
    `INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ON CONSTRAINT projets_contenus_uniq DO UPDATE SET detache_le = NULL, montre_le = NULL, rattache_le = now()
       WHERE projets_contenus.detache_le IS NOT NULL`, [newId("pcont"), projet, auteur, genre, cible]);
}

/** Le propriétaire du projet détache un contenu qu'un membre lui montre : le lien reste daté, le contenu chez son auteur. */
export async function detacherParProprietaire(projet: string, id: string): Promise<void> {
  await pool.query("UPDATE projets_contenus SET detache_le = now(), montre_le = NULL WHERE projet_id = $1 AND id = $2 AND detache_le IS NULL", [projet, id]);
}

export async function detacher(projet: string, auteur: string, id: string): Promise<boolean> {
  return ((await pool.query("DELETE FROM projets_contenus WHERE projet_id = $1 AND auteur_id = $2 AND id = $3", [projet, auteur, id])).rowCount ?? 0) > 0;
}

export async function montrer(projet: string, auteur: string, id: string, oui: boolean): Promise<boolean> {
  return ((await pool.query(
    `UPDATE projets_contenus SET montre_le = CASE WHEN $4 THEN now() END
      WHERE projet_id = $1 AND auteur_id = $2 AND id = $3 AND detache_le IS NULL`, [projet, auteur, id, oui])).rowCount ?? 0) > 0;
}

// ————————————————————————————————————————————————————————————— Site de projet et étude économique (liens existants)

export interface SiteDuProjet { readonly id: string; readonly auteur: string; readonly nom: string; readonly altitude: boolean }
export async function sitesDuProjet(projet: string): Promise<SiteDuProjet[]> {
  return requete<SiteDuProjet & QueryResultRow>(
    `SELECT s.id, s.proprietaire_id AS auteur, s.nom, coalesce(jsonb_typeof(o.donnees->'altitudeReference') = 'object', false) AS altitude
       FROM sites_liens l JOIN sites_projet s ON s.id = l.site_id
       JOIN project_effective_access a ON a.project_id = l.cible AND a.user_id = s.proprietaire_id
       LEFT JOIN sites_observations o ON o.site_id = s.id
      WHERE l.genre = 'projet' AND l.cible = $1 ORDER BY s.modifie_le DESC, s.id`, [projet]);
}

export async function detacherSite(projet: string, auteur: string, site: string): Promise<boolean> {
  return ((await pool.query(
    `DELETE FROM sites_liens l USING sites_projet s
      WHERE l.site_id = s.id AND s.proprietaire_id = $2 AND s.id = $3 AND l.genre = 'projet' AND l.cible = $1`, [projet, auteur, site])).rowCount ?? 0) > 0;
}

export interface EtudeDuProjet { readonly id: string; readonly auteur: string; readonly nom: string; readonly revision: number }
export async function etudesDuProjet(projet: string): Promise<EtudeDuProjet[]> {
  return requete<EtudeDuProjet & QueryResultRow>(
    `SELECT e.id::text AS id, e.utilisateur_id AS auteur, v.document->>'question' AS nom, e.revision
       FROM studio06_etudes e JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
       JOIN project_effective_access a ON a.project_id = e.projet_id AND a.user_id = e.utilisateur_id
      WHERE e.projet_id = $1 AND NOT e.archivee ORDER BY v.enregistre_le DESC, e.id DESC`, [projet]);
}

/** Personnes invitées qui ont accès au projet (le propriétaire n'est pas compté). */
export async function nombreDeMembres(projet: string): Promise<number> {
  const [l] = await requete<{ n: number }>("SELECT count(*)::int AS n FROM project_effective_access WHERE project_id = $1 AND role <> 'proprietaire'", [projet]);
  return l?.n ?? 0;
}

// ————————————————————————————————————————————————————————————— Contenus montrés

/** `modele` : texte JSON tel que rangé, relu hors du fil des requêtes (`lecture-isolee.ts`). */
export interface PlancheRangee { readonly nom: string; readonly version: number; readonly modifieLe: Date; readonly modele: string }
export async function lirePlanche(auteur: string, cible: string): Promise<PlancheRangee | null> {
  const [l] = await requete<PlancheRangee & QueryResultRow>(
    `SELECT nom, version, modifie_le AS "modifieLe", modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2`, [auteur, cible]);
  return l ?? null;
}

export async function lireComposition(auteur: string, cible: string): Promise<{ nom: string; composition: unknown } | null> {
  const [l] = await requete<{ nom: string; composition: unknown }>(
    "SELECT nom, composition FROM geodata_cartes WHERE proprietaire_id = $1 AND id = $2 AND etat = 'active'", [auteur, cible]);
  return l ?? null;
}

/** Couche publique : version publiée du catalogue commun, lisible de tout compte. Emprise en degrés, ou `null`. */
export interface CouchePublique {
  readonly id: string;
  readonly version: string;
  readonly titre: string;
  readonly ouest: number | null;
  readonly sud: number | null;
  readonly est: number | null;
  readonly nord: number | null;
}
export async function couchesPubliques(ids: readonly string[]): Promise<CouchePublique[]> {
  return requete<CouchePublique & QueryResultRow>(
    `SELECT c.id, c.version_id AS version, c.titre, ST_XMin(c.emprise) AS ouest, ST_YMin(c.emprise) AS sud, ST_XMax(c.emprise) AS est, ST_YMax(c.emprise) AS nord
       FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id
      WHERE c.id = ANY($1) AND v.espace_id IS NULL AND v.etat = 'publiee' AND v.droits->>'consultation' = 'autorise'`, [ids]);
}
