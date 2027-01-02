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
/** Partagés nommément seulement, depuis GeoData : jamais montrés à tous les membres. */
export const GENRES_NOMMES = ["jeu", "collection"] as const;
export type GenreLie = GenreRattachable | (typeof GENRES_NOMMES)[number];
export type GenreContenu = GenreLie | "site" | "etude";

export interface LienContenu {
  readonly id: string;
  readonly projet: string;
  readonly auteur: string;
  readonly auteurNom: string;
  readonly genre: GenreLie;
  readonly cible: string;
  readonly montre: boolean;
  /** Partagé nommément avec le compte qui lit. */
  readonly partage: boolean;
  /** Nombre de comptes avec qui ce contenu est partagé nommément ; servi à l'auteur seulement. */
  readonly partages: number;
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
export async function lireFiches(genre: GenreLie, auteur: string, cibles: readonly string[] | null): Promise<FicheContenu[]> {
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
  if (genre === "jeu") {
    return (await requete<LigneFiche>(
      `SELECT j.id::text AS cible, j.nom, j.modifie_le AS date, (SELECT count(*)::int FROM geodata_jeux_contexte_couches k WHERE k.jeu_id = j.id) AS nombre, true AS present
         FROM geodata_jeux_contexte j WHERE j.proprietaire_id = $1 AND ($2::text[] IS NULL OR j.id::text = ANY($2)) ORDER BY j.modifie_le DESC, j.id LIMIT 500`, [auteur, cibles])).map(fiche);
  }
  if (genre === "collection") {
    return (await requete<LigneFiche>(
      `SELECT co.id AS cible, co.nom, co.modifie_le AS date, (SELECT count(*)::int FROM geodata_collection_cartes k WHERE k.collection_id = co.id) AS nombre, co.etat = 'active' AS present
         FROM geodata_collections co WHERE co.proprietaire_id = $1 AND ($2::text[] IS NOT NULL OR co.etat = 'active') AND ($2::text[] IS NULL OR co.id = ANY($2))
        ORDER BY co.modifie_le DESC, co.id LIMIT 500`, [auteur, cibles])).map(fiche);
  }
  return (await requete<LigneFiche>(
    `SELECT * FROM (
       SELECT jeton AS cible, nom, cree_le AS date, NULL::int AS nombre,
              revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date) AS present
         FROM sandbox_presentations WHERE proprietaire_id = $1 AND ($2::text[] IS NULL OR jeton = ANY($2))
     ) p WHERE present OR $2::text[] IS NOT NULL ORDER BY date DESC LIMIT 500`, [auteur, cibles])).map(fiche);
}

/** Le compte participe au projet, sans interruption depuis `depuis` (sa participation en cours est plus ancienne ; sans participation, il en est le propriétaire). */
const PRESENT_DEPUIS = (compte: string, depuis: string) => `(EXISTS (SELECT 1 FROM projects pr WHERE pr.id = c.projet_id AND pr.owner_id = ${compte}
             AND NOT EXISTS (SELECT 1 FROM project_participations pp JOIN people pe ON pe.id = pp.person_id
                              WHERE pp.project_id = pr.id AND pe.user_id = ${compte} AND pp.status = 'active')) OR EXISTS (
           SELECT 1 FROM project_participations pp JOIN people pe ON pe.id = pp.person_id
            WHERE pp.project_id = c.projet_id AND pe.user_id = ${compte} AND pp.status = 'active' AND pp.created_at <= ${depuis}))`;

/** Accès nommé en vigueur : contenu non détaché, accord donné depuis son rattachement, auteur et destinataire présents depuis l'accord, destinataire ayant accès au projet. */
const ACCES_VALABLE = `c.detache_le IS NULL AND x.accorde_le >= c.rattache_le AND ${PRESENT_DEPUIS("c.auteur_id", "x.accorde_le")} AND ${PRESENT_DEPUIS("x.compte_id", "x.accorde_le")}
           AND EXISTS (SELECT 1 FROM project_effective_access ax WHERE ax.project_id = c.projet_id AND ax.user_id = x.compte_id)`;

/**
 * Lien lu avec l'accès actuel de son auteur. Un auteur dont l'accès a pris fin ne montre plus rien ; invité de nouveau, il
 * retrouve ses liens privés : ce qu'il montrait avant (`montre_le` antérieur à sa participation en cours) reste caché
 * jusqu'à ce qu'il le montre encore. `$2` : le compte qui lit ; un accès nommé suit la même règle, des deux côtés.
 */
const LIEN = `SELECT c.id, c.projet_id AS projet, c.auteur_id AS auteur, coalesce(u.display_name, '') AS "auteurNom", c.genre, c.cible, c.detache_le AS "detacheLe",
         c.detache_le IS NULL AND c.montre_le IS NOT NULL AND ${PRESENT_DEPUIS("c.auteur_id", "c.montre_le")} AS montre,
         EXISTS (SELECT 1 FROM projets_contenus_acces x WHERE x.contenu_id = c.id AND x.compte_id = $2 AND ${ACCES_VALABLE}) AS partage,
         (SELECT count(*)::int FROM projets_contenus_acces x WHERE x.contenu_id = c.id AND ${ACCES_VALABLE}) AS partages
    FROM projets_contenus c JOIN project_effective_access a ON a.project_id = c.projet_id AND a.user_id = c.auteur_id
    JOIN users u ON u.id = c.auteur_id
   WHERE c.projet_id = $1`;

/** Présentations qu'un auteur montre en ce moment aux membres d'au moins un projet, selon la même règle que `LIEN`. */
export async function presentationsMontrees(auteur: string): Promise<ReadonlySet<string>> {
  const r = await requete<{ cible: string } & QueryResultRow>(
    `SELECT DISTINCT c.cible FROM projets_contenus c
       JOIN project_effective_access a ON a.project_id = c.projet_id AND a.user_id = c.auteur_id
      WHERE c.auteur_id = $1 AND c.genre = 'presentation' AND c.detache_le IS NULL AND c.montre_le IS NOT NULL
        AND ${PRESENT_DEPUIS("c.auteur_id", "c.montre_le")}`, [auteur]);
  return new Set(r.map((l) => l.cible));
}

/** Liens du projet dont l'auteur a encore accès au projet, ceux que le propriétaire a détachés compris. */
export const listerLiens = (projet: string, lecteur: string) => requete<LienContenu & QueryResultRow>(LIEN + " ORDER BY c.rattache_le, c.id", [projet, lecteur]);

export async function lireLien(projet: string, id: string, lecteur: string): Promise<LienContenu | null> {
  return (await requete<LienContenu & QueryResultRow>(LIEN + " AND c.id = $3", [projet, lecteur, id]))[0] ?? null;
}

/** Lien d'un contenu du compte dans ce projet, s'il y est rattaché. */
export async function lireMonLien(projet: string, auteur: string, genre: GenreLie, cible: string): Promise<LienContenu | null> {
  return (await requete<LienContenu & QueryResultRow>(LIEN + " AND c.auteur_id = $2 AND c.genre = $3 AND c.cible = $4", [projet, auteur, genre, cible]))[0] ?? null;
}

/** Rattache, privé ; un contenu que le propriétaire avait détaché redevient un contenu privé du projet. */
export async function rattacher(projet: string, auteur: string, genre: GenreLie, cible: string, ex: Executeur = pool): Promise<void> {
  await ex.query(
    `INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ON CONSTRAINT projets_contenus_uniq DO UPDATE SET detache_le = NULL, montre_le = NULL, rattache_le = now()
       WHERE projets_contenus.detache_le IS NOT NULL`, [newId("pcont"), projet, auteur, genre, cible]);
}

/** Le propriétaire du projet détache un contenu qu'un membre lui montre : le lien reste daté, le contenu chez son auteur. */
export async function detacherParProprietaire(projet: string, id: string): Promise<void> {
  // Les accès nommés partent avec le lien : rattaché de nouveau, le contenu redevient privé.
  await pool.query(
    `WITH d AS (UPDATE projets_contenus SET detache_le = now(), montre_le = NULL WHERE projet_id = $1 AND id = $2 AND detache_le IS NULL RETURNING id)
     DELETE FROM projets_contenus_acces x USING d WHERE x.contenu_id = d.id`, [projet, id]);
}

export async function detacher(projet: string, auteur: string, id: string): Promise<boolean> {
  return ((await pool.query("DELETE FROM projets_contenus WHERE projet_id = $1 AND auteur_id = $2 AND id = $3", [projet, auteur, id])).rowCount ?? 0) > 0;
}

export async function montrer(projet: string, auteur: string, id: string, oui: boolean): Promise<boolean> {
  return ((await pool.query(
    `UPDATE projets_contenus SET montre_le = CASE WHEN $4 THEN now() END
      WHERE projet_id = $1 AND auteur_id = $2 AND id = $3 AND detache_le IS NULL`, [projet, auteur, id, oui])).rowCount ?? 0) > 0;
}

// ————————————————————————————————————————————————————————————— Accès nommés

export interface MembreDuPartage {
  readonly compte: string;
  readonly nom: string;
  readonly role: string;
  /** Date de l'accord ; `null` : ce contenu n'est pas partagé avec cette personne. */
  readonly accordeLe: Date | null;
}

/** Personnes qui ont accès au projet, l'auteur excepté, avec l'accès nommé que chacune a sur ce contenu. */
export async function membresDuPartage(projet: string, auteur: string, contenu: string | null): Promise<MembreDuPartage[]> {
  return requete<MembreDuPartage & QueryResultRow>(
    `SELECT a.user_id AS compte, coalesce(nullif(btrim(u.display_name), ''), u.email) AS nom, a.role,
            (SELECT x.accorde_le FROM projets_contenus_acces x JOIN projets_contenus c ON c.id = x.contenu_id
              WHERE x.contenu_id = $3 AND x.compte_id = a.user_id AND ${ACCES_VALABLE}) AS "accordeLe"
       FROM project_effective_access a JOIN users u ON u.id = a.user_id
      WHERE a.project_id = $1 AND a.user_id <> $2 ORDER BY lower(coalesce(nullif(btrim(u.display_name), ''), u.email)), a.user_id`, [projet, auteur, contenu]);
}

/** Autres projets où l'auteur partage ce contenu : leur identifiant et le nombre de personnes, `null` = tous les membres. */
export async function partagesAilleurs(projet: string, auteur: string, genre: GenreLie, cible: string): Promise<{ projet: string; personnes: number | null }[]> {
  return requete(
    `SELECT projet, personnes FROM (
       SELECT c.projet_id AS projet, c.rattache_le, CASE WHEN c.montre_le IS NOT NULL AND ${PRESENT_DEPUIS("c.auteur_id", "c.montre_le")} THEN NULL
              ELSE (SELECT count(*)::int FROM projets_contenus_acces x WHERE x.contenu_id = c.id AND ${ACCES_VALABLE}) END AS personnes
         FROM projets_contenus c JOIN project_effective_access a ON a.project_id = c.projet_id AND a.user_id = c.auteur_id
        WHERE c.auteur_id = $2 AND c.genre = $3 AND c.cible = $4 AND c.projet_id <> $1 AND c.detache_le IS NULL) p
      WHERE personnes IS NULL OR personnes > 0 ORDER BY rattache_le DESC, projet LIMIT 50`, [projet, auteur, genre, cible]);
}

/**
 * Partage un contenu de l'auteur avec un compte qui a déjà accès au projet ; faux s'il ne l'a pas. Le contenu est rattaché
 * s'il ne l'est pas. L'accès au projet est contrôlé dans l'écriture même : rien n'est accordé à un compte qui vient de partir.
 */
export async function partagerAvec(projet: string, auteur: string, genre: GenreLie, cible: string, compte: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await rattacher(projet, auteur, genre, cible, client);
    const r = await client.query(
      // L'heure de l'écriture, pas celle du début : un rattachement simultané du même auteur ne doit pas la précéder.
      `INSERT INTO projets_contenus_acces (contenu_id, compte_id, accorde_le)
       SELECT c.id, a.user_id, clock_timestamp() FROM projets_contenus c JOIN project_effective_access a ON a.project_id = c.projet_id
        WHERE c.projet_id = $1 AND c.auteur_id = $2 AND c.genre = $3 AND c.cible = $4 AND a.user_id = $5 AND a.user_id <> c.auteur_id
       ON CONFLICT (contenu_id, compte_id) DO UPDATE SET accorde_le = excluded.accorde_le`, [projet, auteur, genre, cible, compte]);
    await client.query(r.rowCount ? "COMMIT" : "ROLLBACK");
    return !!r.rowCount;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Retire un accès nommé ; sans effet s'il n'existe plus. */
export async function retirerAcces(projet: string, auteur: string, genre: GenreLie, cible: string, compte: string): Promise<void> {
  await pool.query(
    `DELETE FROM projets_contenus_acces x USING projets_contenus c
      WHERE x.contenu_id = c.id AND c.projet_id = $1 AND c.auteur_id = $2 AND c.genre = $3 AND c.cible = $4 AND x.compte_id = $5`, [projet, auteur, genre, cible, compte]);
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

export interface CoucheDeJeu { readonly couche: string; readonly version: string; readonly plafond: number; readonly filtre: { readonly propriete: string; readonly valeurs: readonly string[] } | null }
/** Jeu de contexte de l'auteur, sans son centre ni son contour : la lecture ne les demande même pas. `coteM` nul : borné par une zone. */
export async function lireJeuDe(auteur: string, cible: string): Promise<{ nom: string; coteM: number | null; couches: CoucheDeJeu[] } | null> {
  const [j] = await requete<{ nom: string; cote: number | null }>("SELECT nom, CASE WHEN origine_centre <> 'zone' THEN cote_m END AS cote FROM geodata_jeux_contexte WHERE proprietaire_id = $1 AND id::text = $2", [auteur, cible]);
  if (!j) return null;
  const couches = await requete<CoucheDeJeu & QueryResultRow>(
    "SELECT couche_id AS couche, version_id AS version, plafond, filtre FROM geodata_jeux_contexte_couches WHERE jeu_id::text = $1 ORDER BY rang", [cible]);
  return { nom: j.nom, coteM: j.cote === null ? null : Number(j.cote), couches };
}

/** Collection de l'auteur : titre et ses cartes actives, dans leur ordre. */
export async function lireCollectionDe(auteur: string, cible: string): Promise<{ nom: string; cartes: { cible: string; nom: string }[] } | null> {
  const [c] = await requete<{ nom: string }>("SELECT nom FROM geodata_collections WHERE proprietaire_id = $1 AND id = $2 AND etat = 'active'", [auteur, cible]);
  if (!c) return null;
  const cartes = await requete<{ cible: string; nom: string }>(
    `SELECT ca.id AS cible, ca.nom FROM geodata_collection_cartes k JOIN geodata_cartes ca ON ca.id = k.carte_id
      WHERE k.collection_id = $1 AND ca.proprietaire_id = $2 AND ca.etat = 'active' ORDER BY k.rang, ca.nom, ca.id`, [cible, auteur]);
  return { ...c, cartes };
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
