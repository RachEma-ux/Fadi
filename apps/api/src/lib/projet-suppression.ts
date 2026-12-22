/**
 * Suppression d'un projet : contrôle préalable et exécution.
 *
 * Un projet où une autre personne a travaillé ne se supprime pas ; il se clôt, ou sa propriété se transmet. Le contrôle
 * est fait deux fois, à la lecture (ce qui partira, ce qui restera) puis dans la transaction, sous verrous, avec
 * l'empreinte de la liste vue. Aucune des deux ne donne le nom ni l'action d'un membre.
 * Le sort de chaque table est déclaré dans `projet-suppression-tables.ts` ; ce qui n'y est pas déclaré bloque.
 */
import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { db } from "../db/client.js";
import { audit } from "./audit.js";
import { RACINES, SORTS, type SortTable } from "./projet-suppression-tables.js";
import { projectHasSharedReviewPackages, REVUES_PARTAGEES_MESSAGE } from "./reviews-core.js";
import type { Tx } from "./step-rows.js";
import { projectHasIssuedStudioPublications, PUBLICATIONS_DIFFUSEES_MESSAGE } from "./studio-publications.js";
import { purgerEtudesStudio05 } from "./studio05-purge.js";
import { purgerEtudesStudio06 } from "./studio06-purge.js";

type Lecteur = Pick<Tx, "execute" | "select">;

export const MESSAGES_BLOCAGE = {
  publications_diffusees: PUBLICATIONS_DIFFUSEES_MESSAGE,
  revues_partagees: REVUES_PARTAGEES_MESSAGE,
  transmission_approuvee: "Une étude de ce projet est transmise au Parcours : le projet se clôt, il ne se supprime pas.",
  autre_editeur: "Un autre membre a pu modifier ce projet : il se clôt ou se transfère, il ne se supprime pas.",
  travail_signe: "Un autre membre a travaillé dans ce projet : il se clôt ou se transfère, il ne se supprime pas.",
  controle_illisible: "Une partie du projet n'a pas pu être contrôlée : il ne peut pas être supprimé pour le moment.",
} as const;
export type Blocage = keyof typeof MESSAGES_BLOCAGE;

const identifiant = (table: string): SQL => (table.includes(".") ? sql`${sql.identifier(table.split(".")[0]!)}.${sql.identifier(table.split(".")[1]!)}` : sql`${sql.identifier(table)}`);

async function lignes<T>(q: Pick<Lecteur, "execute">, requete: SQL): Promise<T[]> {
  return (await q.execute(requete)).rows as T[];
}

/** Lignes de la table qui partent avec le projet. */
function duProjet(table: string, projetId: string): SQL {
  const chemins = SORTS[table]!.par.map(([parent, colonne, cle]) => (parent === ""
    ? sql`${sql.identifier(colonne)} = ${projetId}`
    : sql`${sql.identifier(colonne)} IN (SELECT ${sql.identifier(cle)} FROM ${identifiant(parent)} WHERE ${duProjet(parent, projetId)})`));
  return sql`(${sql.join(chemins, sql` OR `)})`;
}

/** Lignes signées d'un autre compte que le propriétaire ; `null` : la table ne porte aucun auteur. */
function dAutrui(s: SortTable, proprietaire: string): SQL | null {
  const signees = [
    ...(s.auteurs ?? []).map((c) => sql`${sql.identifier(c)} IS DISTINCT FROM ${proprietaire}`),
    ...(s.acteurs ?? []).map((c) => sql`${sql.identifier(c)} <> ${proprietaire}`),
  ];
  if (!signees.length) return null;
  return sql.join([
    sql`(${sql.join(signees, sql` OR `)})`,
    ...(s.remplie ? [sql`${sql.identifier(s.remplie)} IS NOT NULL`] : []),
    ...(s.vide ? [sql`${sql.identifier(s.vide)} IS NULL`] : []),
  ], sql` AND `);
}

/** Tables réellement effacées en cascade, avec leurs colonnes de compte, relevées dans la base. */
export async function tablesEnCascade(q: Pick<Lecteur, "execute">): Promise<{ table: string; comptes: string[] }[]> {
  return lignes(q, sql`
    WITH RECURSIVE t(oid) AS (
      SELECT to_regclass('public.' || r)::oid FROM unnest(${sql.param([...RACINES])}::text[]) r
      UNION
      SELECT c.conrelid FROM pg_constraint c JOIN t ON c.confrelid = t.oid WHERE c.contype = 'f' AND c.confdeltype = 'c'
    )
    SELECT CASE WHEN n.nspname = 'public' THEN r.relname::text ELSE n.nspname || '.' || r.relname END AS "table",
           ARRAY(SELECT DISTINCT a.attname::text FROM pg_constraint u JOIN pg_attribute a ON a.attrelid = u.conrelid AND a.attnum = ANY (u.conkey)
                  WHERE u.conrelid = t.oid AND u.contype = 'f' AND u.confrelid = to_regclass('public.users')) AS comptes
      FROM t JOIN pg_class r ON r.oid = t.oid JOIN pg_namespace n ON n.oid = r.relnamespace
     WHERE t.oid <> to_regclass('public.projects')
     ORDER BY 1`);
}

/** Ce que la base efface et que le registre ne déclare pas ; vide : le contrôle sait tout lire. */
export function nonDeclares(cascade: readonly { table: string; comptes: readonly string[] }[]): string[] {
  return cascade.flatMap(({ table, comptes }) => {
    const s = SORTS[table];
    if (!s) return [table];
    const connues = new Set([...(s.auteurs ?? []), ...(s.acteurs ?? []), ...(s.cites ?? [])]);
    return comptes.filter((c) => !connues.has(c)).map((c) => `${table}.${c}`);
  });
}

/**
 * Un autre compte a eu le droit de modifier le projet : rôle encore enregistré (une participation terminée le garde), ou
 * trace au journal d'un rôle changé, retiré ou d'une propriété transmise. Un simple contact n'a jamais eu d'accès.
 */
async function autreEditeur(q: Pick<Lecteur, "execute">, projetId: string, proprietaire: string): Promise<boolean> {
  const [r] = await lignes<{ oui: boolean }>(q, sql`
    SELECT EXISTS (
      SELECT 1 FROM project_participations pp JOIN project_role_assignments ra ON ra.participation_id = pp.id
        LEFT JOIN people pe ON pe.id = pp.person_id
       WHERE pp.project_id = ${projetId} AND pp.status <> 'contact' AND ra.role = 'concepteur' AND pe.user_id IS DISTINCT FROM ${proprietaire}
    ) OR EXISTS (
      SELECT 1 FROM admin.audit_log
       WHERE target_type = 'project' AND target_id = ${projetId}
         AND ((action = 'project.ownership.transferred' AND metadata->>'fromOwnerId' IS DISTINCT FROM ${proprietaire})
           OR ((action LIKE 'project.member.%' OR action LIKE 'participation.%')
             AND (metadata->>'role' IN ('editeur', 'concepteur') OR metadata->>'roleBefore' IN ('editeur', 'concepteur') OR metadata->>'roleAfter' IN ('editeur', 'concepteur'))
             AND metadata->>'memberId' IS DISTINCT FROM ${proprietaire}
             -- Rôle donné à une fiche sans compte (membre écrit vide) : personne n'a pu s'en servir.
             AND (action LIKE 'participation.role_%' AND metadata->'memberId' = 'null'::jsonb) IS NOT TRUE))
    ) AS oui`);
  return r!.oui;
}

async function travailSigne(q: Pick<Lecteur, "execute">, projetId: string, proprietaire: string): Promise<boolean> {
  const controles = Object.entries(SORTS).flatMap(([table, s]) => {
    const autres = dAutrui(s, proprietaire);
    return autres ? [sql`EXISTS (SELECT 1 FROM ${identifiant(table)} WHERE ${duProjet(table, projetId)} AND ${autres})`] : [];
  });
  const [r] = await lignes<{ oui: boolean }>(q, sql`SELECT ${sql.join(controles, sql` OR `)} AS oui`);
  return r!.oui;
}

export interface ControleSuppression {
  possible: boolean;
  blocages: { code: Blocage; message: string }[];
  /** Ce qui est effacé, en nombres. */
  effaces: { fichiers: number; documents: number; versionsAtelier: number; etudesStudio: number; etudesSite: number; etudesEconomiques: number; invitations: number };
  /** Ce qui reste : contenus du propriétaire dont le lien est coupé, et liens publics encore ouverts parmi eux. */
  gardes: { planches: number; cartes: number; presentations: number; liensPublics: number };
  /** Autres membres qui perdent l'accès. */
  membres: number;
  empreinte: string;
}

async function controler(q: Lecteur, projetId: string, proprietaire: string, revision: number): Promise<ControleSuppression> {
  const codes: Blocage[] = [];
  if (await projectHasIssuedStudioPublications(q as Tx, projetId)) codes.push("publications_diffusees");
  if (await projectHasSharedReviewPackages(q as Tx, projetId)) codes.push("revues_partagees");
  if (nonDeclares(await tablesEnCascade(q)).length) codes.push("controle_illisible");
  const [k5] = await lignes<{ oui: boolean }>(q, sql`
    SELECT EXISTS (SELECT 1 FROM studio05_decisions_k5 WHERE projet_id = ${projetId} AND etat = 'approuvee')
        OR EXISTS (SELECT 1 FROM studio06_decisions_k5 WHERE projet_id = ${projetId} AND etat = 'approuvee') AS oui`);
  if (k5!.oui) codes.push("transmission_approuvee");
  if (await autreEditeur(q, projetId, proprietaire)) codes.push("autre_editeur");
  if (await travailSigne(q, projetId, proprietaire)) codes.push("travail_signe");

  const [n] = await lignes<ControleSuppression["effaces"] & ControleSuppression["gardes"] & { membres: number }>(q, sql`
    SELECT (SELECT count(*) FROM step_files WHERE project_id = ${projetId})::int AS fichiers,
           (SELECT count(*) FROM produced_documents WHERE project_id = ${projetId})::int AS documents,
           (SELECT count(*) FROM atelier_versions WHERE project_id = ${projetId})::int AS "versionsAtelier",
           (SELECT count(*) FROM studio_studies WHERE project_id = ${projetId})::int AS "etudesStudio",
           (SELECT count(*) FROM studio05_etudes WHERE projet_id = ${projetId} AND utilisateur_id = ${proprietaire})::int AS "etudesSite",
           (SELECT count(*) FROM studio06_etudes WHERE projet_id = ${projetId} AND utilisateur_id = ${proprietaire})::int AS "etudesEconomiques",
           (SELECT count(*) FROM auth.invitations WHERE project_id = ${projetId} AND status = 'pending')::int AS invitations,
           (SELECT count(*) FROM projets_contenus WHERE projet_id = ${projetId} AND auteur_id = ${proprietaire} AND genre = 'planche' AND detache_le IS NULL)::int AS planches,
           (SELECT count(*) FROM projets_contenus WHERE projet_id = ${projetId} AND auteur_id = ${proprietaire} AND genre = 'carte' AND detache_le IS NULL)::int AS cartes,
           (SELECT count(*) FROM projets_contenus WHERE projet_id = ${projetId} AND auteur_id = ${proprietaire} AND genre = 'presentation' AND detache_le IS NULL)::int AS presentations,
           (SELECT count(*) FROM projets_contenus c JOIN sandbox_presentations p ON p.jeton = c.cible
             WHERE c.projet_id = ${projetId} AND c.auteur_id = ${proprietaire} AND c.genre = 'presentation' AND c.detache_le IS NULL AND p.revoque_le IS NULL AND (p.echeance IS NULL OR p.echeance >= current_date))::int AS "liensPublics",
           (SELECT count(DISTINCT user_id) FROM project_effective_access WHERE project_id = ${projetId} AND user_id <> ${proprietaire})::int AS membres`);
  const vue = {
    possible: codes.length === 0,
    blocages: codes.map((code) => ({ code, message: MESSAGES_BLOCAGE[code] })),
    effaces: {
      fichiers: n!.fichiers, documents: n!.documents, versionsAtelier: n!.versionsAtelier, etudesStudio: n!.etudesStudio,
      etudesSite: n!.etudesSite, etudesEconomiques: n!.etudesEconomiques, invitations: n!.invitations,
    },
    gardes: { planches: n!.planches, cartes: n!.cartes, presentations: n!.presentations, liensPublics: n!.liensPublics },
    membres: n!.membres,
  };
  // La révision de l'Atelier entre dans l'empreinte : un modèle modifié depuis la lecture demande une nouvelle confirmation.
  return { ...vue, empreinte: createHash("sha256").update(JSON.stringify([projetId, proprietaire, revision, vue])).digest("hex") };
}

/** Lecture du contrôle, dans un instantané unique. */
export async function lireControleSuppression(projet: { id: string; ownerId: string; modelRevision: number }): Promise<ControleSuppression> {
  return db.transaction((tx) => controler(tx, projet.id, projet.ownerId, projet.modelRevision), { isolationLevel: "repeatable read", accessMode: "read only" });
}

/**
 * Verrouille, du projet vers ses feuilles, toute ligne à laquelle une autre peut s'accrocher : une écriture en cours est
 * attendue puis contrôlée, une écriture qui arrive attend et trouve le projet supprimé.
 */
async function verrouillerParents(tx: Tx, projetId: string): Promise<void> {
  const profondeur = (t: string): number => 1 + Math.max(0, ...SORTS[t]!.par.map(([p]) => (p === "" ? 0 : profondeur(p))));
  const parents = [...new Set(Object.values(SORTS).flatMap((s) => s.par.map(([p]) => p)).filter((p) => p !== ""))]
    .sort((a, b) => profondeur(a) - profondeur(b) || (a < b ? -1 : 1));
  for (const p of parents) await tx.execute(sql`SELECT 1 FROM ${identifiant(p)} WHERE ${duProjet(p, projetId)} FOR UPDATE`);
}

export type RefusSuppression = { statut: 404 | 409; error: string; message: string; blocages?: ControleSuppression["blocages"] };

/** Supprime le projet du demandeur si le contrôle refait sous verrous est celui qu'il a vu ; sinon dit pourquoi. */
export async function supprimerProjet(entree: { projetId: string; demandeur: string; code: string; empreinte: string; ip: string | null }): Promise<RefusSuppression | null> {
  const { projetId, demandeur } = entree;
  return db.transaction(async (tx) => {
    const [p] = await lignes<{ owner_id: string; code: string; model_revision: number }>(tx, sql`SELECT owner_id, code, model_revision FROM projects WHERE id = ${projetId} FOR UPDATE`);
    if (!p || p.owner_id !== demandeur) return { statut: 404 as const, error: "not_found", message: "Projet introuvable." };
    await verrouillerParents(tx, projetId);
    const vu = await controler(tx, projetId, demandeur, p.model_revision);
    if (!vu.possible) return { statut: 409 as const, error: vu.blocages[0]!.code, message: vu.blocages[0]!.message, blocages: vu.blocages };
    if (entree.code !== p.code) return { statut: 409 as const, error: "code_different", message: "Le code saisi n'est pas celui du projet : rien n'est supprimé." };
    if (entree.empreinte !== vu.empreinte) return { statut: 409 as const, error: "projet_modifie", message: "Le projet a changé depuis cette lecture : relisez ce qui sera supprimé." };

    await tx.execute(sql`DELETE FROM projects WHERE id = ${projetId}`);
    // Études de site et études économiques rattachées : effacées après le projet, leur garde l'exige. Celles du propriétaire
    // seulement ; une étude d'un autre compte ferait échouer toute la suppression.
    await purgerEtudesStudio05(tx, [projetId], demandeur);
    await purgerEtudesStudio06(tx, [projetId], demandeur);
    const [reste] = await lignes<{ oui: boolean }>(tx, sql`
      SELECT EXISTS (SELECT 1 FROM studio05_etudes WHERE projet_id = ${projetId}) OR EXISTS (SELECT 1 FROM studio06_etudes WHERE projet_id = ${projetId}) AS oui`);
    if (reste!.oui) throw new Error("suppression annulée : une étude d'un autre compte est rattachée au projet");
    await tx.execute(sql`DELETE FROM sites_liens WHERE genre = 'projet' AND cible = ${projetId}`);
    await audit(tx, {
      actorId: demandeur, action: "project.deleted", target: { type: "project", id: projetId },
      metadata: { ...vu.effaces, ...vu.gardes, membres: vu.membres }, ip: entree.ip,
    });
    return null;
  });
}
