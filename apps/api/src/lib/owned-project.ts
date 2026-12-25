import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { CAPACITE_DU_BESOIN, capaciteDansPortee, type AttributionPortee, type CiblePortee } from "@parcours/domain-model";
import type { Request, Response } from "express";
import { db } from "../db/client.js";
import { projectEffectiveAccess, projectSupportGrants, projects, users, type EditingLock } from "../db/schema.js";
import { requeteDeProjet } from "./requete-projet.js";

/**
 * Accès à un projet, vérifié côté serveur à chaque route — jamais seulement
 * « l'utilisateur est connecté » (AGENTS.md et Definition of Done).
 *
 * Rôles : le propriétaire (`projects.owner_id`) peut tout ; un membre
 * `editeur` lit et modifie ; un membre `lecteur` lit et commente. Chaque
 * route déclare ce dont elle a besoin (`need`) ; un projet inaccessible
 * reste introuvable (404), un rôle insuffisant est refusé (403) avec le
 * motif.
 */
export type ProjectRole = "proprietaire" | "editeur" | "lecteur" | "support";
/**
 * `modify` = `write` **et** le modèle du projet peut être modifié : la référence protégée de l'exemple
 * (`example_mode = 'reference'`, D-016 / D-194) n'est jamais écrite par l'Atelier, même par un appel direct à
 * l'API ; l'interface crée la copie de travail à la première modification, le serveur refuse le reste (403
 * `reference-protegee`). Les routes qui n'écrivent pas le modèle (essais à blanc, versions nommées,
 * publications, verrous, copies) restent en `write` ; la transmission de la parcelle (étape 01), qui écrit le modèle par
 * des commandes internes, est en `modify` comme les routes de l'Atelier.
 */
export type ProjectNeed = "read" | "comment" | "write" | "modify" | "owner" | "export" | "approve" | "publish";

/**
 * `support` (D-2, UM-4) : administrateur de la plateforme muni d'un accès support **actif** accordé par le propriétaire
 * (`project_support_grants`, ≤ 72 h) — lecture seule : ni commentaire, ni écriture, ni export ou téléchargement. Le rôle
 * plateforme seul ne donne jamais accès à un projet.
 *
 * `export` (revue de sécurité de la PR #255) : sortir du contenu du projet — fichier téléchargé, document produit (et sa
 * trace de production), archive, copie vers un autre projet, publication servie comme source d'un autre projet. Déclaré
 * par chaque route concernée : la garde de chemin `supportReadOnlyGuard` n'est qu'une défense supplémentaire, jamais la
 * frontière. Propriétaire et éditeur exportent ; l'accès support jamais. Un `lecteur` n'exporte que si le propriétaire le
 * lui a accordé (`project_participations.can_export`, écart E2 du 2026-10-24, tranche CR-D4) : TRUE pour les lecteurs antérieurs
 * à cette règle (aucune régression), FALSE par défaut pour un nouveau lecteur — `exportAllowed(access)`.
 */
const ALLOWED: Record<ProjectNeed, readonly ProjectRole[]> = {
  read: ["proprietaire", "editeur", "lecteur", "support"],
  comment: ["proprietaire", "editeur", "lecteur"],
  write: ["proprietaire", "editeur"],
  modify: ["proprietaire", "editeur"],
  owner: ["proprietaire"],
  export: ["proprietaire", "editeur"],
  // Phase 2 (OP-D3 c) : approbation et diffusion Studio — le propriétaire, ou un rôle Approbateur / Diffuseur de portée
  // projet porté par une participation active (`canApprove`, `canPublish` de l'accès chargé : `accessAllows`).
  approve: ["proprietaire"],
  publish: ["proprietaire"],
};

/** Droit du rôle seul. Pour `export`, le droit accordé à un lecteur est dans l'accès : `accessAllows`. */
export function roleAllows(role: ProjectRole, need: ProjectNeed): boolean {
  return ALLOWED[need].includes(role);
}

/**
 * Portées étroites (reliquat de la phase 2, `docs/workstreams/organisations-participation/portees-etroites.md`) : une
 * attribution `etude` / `variante` / `revision` / `documents` n'ouvre JAMAIS le projet (sans rôle de portée projet, la vue
 * ne renvoie rien et l'accès reste un 404) ; pour un participant qui lit déjà le projet, elle AJOUTE la capacité de son
 * rôle (`capaciteDansPortee`, règle pure partagée) sur la seule ressource visée (`cible`, relue en base par l'appelant).
 * L'accès support n'en reçoit jamais. Sans `cible`, rien ne change : les routes non retenues gardent leur règle.
 */
export function porteeAllows(access: Pick<AccessibleProject, "role"> & { portees?: readonly AttributionPortee[] | undefined }, need: ProjectNeed, cible: CiblePortee | undefined): AttributionPortee | null {
  if (!cible || access.role === "support" || access.role === "proprietaire") return null;
  const capacite = CAPACITE_DU_BESOIN[need];
  return capacite ? capaciteDansPortee(access.portees ?? [], capacite, cible) : null;
}

/** Droit de l'accès chargé : le rôle, plus l'export explicitement accordé à un lecteur (E2). */
export function accessAllows(access: Pick<AccessibleProject, "role" | "canExport"> & Partial<Pick<AccessibleProject, "canApprove" | "canPublish">>, need: ProjectNeed): boolean {
  if (need === "export" && access.role === "lecteur") return access.canExport;
  if (access.role !== "support" && need === "approve" && access.canApprove) return true;
  if (access.role !== "support" && need === "publish" && access.canPublish) return true;
  return roleAllows(access.role, need);
}

export const FORBIDDEN_MESSAGE: Record<ProjectNeed, string> = {
  read: "Accès refusé.",
  comment: "Accès refusé.",
  write: "Ce projet vous est partagé en lecture : les modifications sont réservées à son propriétaire et à ses éditeurs.",
  modify: "Ce projet vous est partagé en lecture : les modifications sont réservées à son propriétaire et à ses éditeurs.",
  owner: "Action réservée au propriétaire du projet.",
  export: "Export et téléchargement réservés au propriétaire, aux éditeurs et aux lecteurs à qui le propriétaire les a accordés.",
  approve: "Approbation réservée au propriétaire du projet et aux participants qui portent le rôle Approbateur du projet.",
  publish: "Diffusion réservée au propriétaire du projet et aux participants qui portent le rôle Diffuseur du projet.",
};

/** Refus d'un accès support (lecture seule) : export ou modification. */
export const SUPPORT_NO_EXPORT = { error: "support_no_export", message: "Accès support en lecture seule : export et téléchargement exclus." } as const;
export const SUPPORT_READ_ONLY = { error: "support_read_only", message: "Accès support en lecture seule : aucune modification ni commentaire." } as const;

type ProjectRow = typeof projects.$inferSelect;

/** Message du refus serveur sur la référence protégée — le même constat que la barre de l'Atelier. */
export const REFERENCE_PROTEGEE_MESSAGE =
  "Exemple protégé : la référence n'est jamais modifiée. Travaillez dans une copie (POST /projects/:id/copies) ; l'Atelier la crée de lui-même à la première modification.";

/** La référence protégée de l'exemple importé (`example_mode = 'reference'`) : lisible, copiable, jamais écrite. */
export function estReferenceProtegee(project: Pick<ProjectRow, "exampleMode">): boolean {
  return project.exampleMode === "reference";
}
/** `canExport` : le rôle exporte (propriétaire, éditeur) ou l'export a été accordé à ce lecteur ; jamais l'accès support. */
export type AccessibleProject = ProjectRow & {
  role: ProjectRole; canExport: boolean; canApprove: boolean; canPublish: boolean;
  /** Attributions de portée étroite de la participation active (vide pour le propriétaire et l'accès support). */
  portees?: readonly AttributionPortee[];
};

/** Durée d'une réservation d'édition ; renouvelable tant que l'éditeur travaille. */
export const EDITING_LOCK_MINUTES = 30;

/** Le verrou d'édition du projet s'il est encore valable, sinon null (un verrou expiré n'existe plus). */
export function activeLock(project: Pick<ProjectRow, "editingLock">, now = new Date()): EditingLock | null {
  const lock = project.editingLock;
  if (!lock || !lock.expiresAt) return null;
  return new Date(lock.expiresAt).getTime() > now.getTime() ? lock : null;
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: process.env["FADI_TZ"] ?? "Europe/Paris" });

export function lockedMessage(lock: EditingLock): string {
  return `Édition réservée par ${lock.email} jusqu'à ${hhmm(lock.expiresAt)} : lecture et commentaires seulement ; demandez-lui de rendre la main, ou attendez l'échéance.`;
}

/**
 * Le projet et le rôle de l'utilisateur, en une requête ; `null` quand il n'y a aucun accès.
 *
 * Phase 2 (Issue #262, OP-D3 c) : la décision vient de la seule vue `project_effective_access` (init.sql) — le
 * propriétaire, sinon une participation active et commencée portant un rôle métier de portée projet (Concepteur →
 * `editeur` ; Lecteur, Relecteur, Coordinateur, Approbateur, Diffuseur → `lecteur`). Une participation suspendue,
 * terminée, sans rôle de projet ou un simple contact ne donne rien. `project_members` n'est pas lu ici : depuis le lot
 * OP-PONT, ce n'est plus qu'une vue de compatibilité dérivée des participations (le partage s'écrit dans
 * `project-access-db.ts`).
 *
 * `usage: "existence"` : l'appelant ne sert que l'existence, le rôle ou le nom contrôlé d'un autre projet, jamais son contenu.
 */
export async function loadProjectAccess(projectId: string, userId: string, executor: Pick<typeof db, "select"> = db, usage: "contenu" | "existence" = "contenu"): Promise<AccessibleProject | null> {
  return (await accesOuverts([projectId], userId, executor, usage)).get(projectId) ?? null;
}

/**
 * Le même verdict que `loadProjectAccess` pour plusieurs projets, en une lecture (BD-4.4b) : seuls les projets accessibles
 * sont rendus, dans l'ordre demandé. Une seconde lecture, unique elle aussi, cherche un accès support pour les projets que
 * la vue n'ouvre pas.
 */
export async function loadProjectAccessMany(projectIds: Iterable<string>, userId: string, executor: Pick<typeof db, "select"> = db, usage: "contenu" | "existence" = "contenu"): Promise<Map<string, AccessibleProject>> {
  return accesOuverts([...new Set(projectIds)], userId, executor, usage);
}

async function accesOuverts(ids: readonly string[], userId: string, executor: Pick<typeof db, "select">, usage: "contenu" | "existence"): Promise<Map<string, AccessibleProject>> {
  const requete = requeteDeProjet.getStore();
  const lus = ids.length ? await lireAcces(ids, userId, executor) : new Map<string, AccessibleProject>();
  const out = new Map<string, AccessibleProject>();
  for (const id of ids) {
    const acces = lus.get(id);
    if (!acces) continue;
    // Depuis la requête d'un projet, le contenu d'un AUTRE projet du même compte demande l'export de cet autre projet.
    if (usage === "contenu" && requete && requete.compte === userId && requete.projet !== id && !accessAllows(acces, "export")) continue;
    out.set(id, acces);
  }
  return out;
}

/** Refus d'une opération qui ferait passer le contenu d'un projet dans un autre sans l'export de sa source. */
export const EXPORT_DE_LA_SOURCE = { erreur: "export-requis", message: "Cette opération lit le contenu d’un autre projet : elle demande le droit d’export sur ce projet." } as const;

async function lireAcces(ids: readonly string[], userId: string, executor: Pick<typeof db, "select">): Promise<Map<string, AccessibleProject>> {
  const rows = await executor
    .select({
      project: projects, role: projectEffectiveAccess.role, canExport: projectEffectiveAccess.canExport, canApprove: projectEffectiveAccess.canApprove, canPublish: projectEffectiveAccess.canPublish,
      // Mêmes conditions que la vue (participation active et commencée, personne liée à ce compte) ; retenues seulement
      // quand la vue ouvre déjà le projet (rôle non nul) : une portée étroite seule ne donne rien.
      portees: sql<AttributionPortee[] | null>`(SELECT coalesce(json_agg(json_build_object('role', ra.role, 'scopeType', ra.scope_type, 'scopeId', ra.scope_id) ORDER BY ra.id), '[]'::json)
        FROM project_role_assignments ra
        JOIN project_participations pp ON pp.id = ra.participation_id
        JOIN people pe ON pe.id = pp.person_id
       WHERE pp.project_id = ${projects.id} AND pe.user_id = ${userId} AND ra.scope_type <> 'projet'
         AND pp.status = 'active' AND (pp.starts_on IS NULL OR pp.starts_on <= current_date))`,
    })
    .from(projects)
    .leftJoin(projectEffectiveAccess, and(eq(projectEffectiveAccess.projectId, projects.id), eq(projectEffectiveAccess.userId, userId)))
    .where(parmi(projects.id, ids))
    .limit(ids.length);
  const out = new Map<string, AccessibleProject>(), fermes: (typeof rows)[number][] = [];
  for (const row of rows) {
    if (!row.role) { fermes.push(row); continue; }
    out.set(row.project.id, {
      ...row.project, role: row.role, canExport: row.canExport ?? false, canApprove: row.canApprove ?? false, canPublish: row.canPublish ?? false,
      portees: row.role === "proprietaire" ? [] : row.portees ?? [],
    });
  }
  if (fermes.length) {
    const support = await accesSupportActifs(fermes.map((r) => r.project.id), userId, executor);
    for (const { project } of fermes) if (support.has(project.id)) out.set(project.id, { ...project, role: "support", canExport: false, canApprove: false, canPublish: false });
  }
  return out;
}

/**
 * L'accès support actif d'un administrateur sur ce projet, ou null. Revérifié à chaque requête : compte toujours
 * administrateur et actif, accès ni révoqué ni expiré (un accès expiré redevient un 404).
 */
export async function activeSupportGrant(projectId: string, userId: string, executor: Pick<typeof db, "select"> = db): Promise<{ id: string; expiresAt: Date } | null> {
  return (await accesSupportActifs([projectId], userId, executor)).get(projectId) ?? null;
}

async function accesSupportActifs(ids: readonly string[], userId: string, executor: Pick<typeof db, "select">): Promise<Map<string, { id: string; expiresAt: Date }>> {
  const rows = await executor
    .select({ projectId: projectSupportGrants.projectId, id: projectSupportGrants.id, expiresAt: projectSupportGrants.expiresAt })
    .from(projectSupportGrants)
    .innerJoin(users, eq(users.id, projectSupportGrants.adminId))
    .where(and(
      parmi(projectSupportGrants.projectId, ids),
      eq(projectSupportGrants.adminId, userId),
      isNull(projectSupportGrants.revokedAt),
      gt(projectSupportGrants.expiresAt, new Date()),
      eq(users.platformRole, "admin"),
      eq(users.status, "active"),
      // Un accès support n'est utilisable que par un administrateur dont la double authentification est active : un mot
      // de passe d'administrateur volé ne suffit pas à lire un projet client (revue Multi-Arena, faille 1).
      isNotNull(users.totpEnabledAt),
    ));
  const out = new Map<string, { id: string; expiresAt: Date }>();
  for (const { projectId, id, expiresAt } of rows) if (!out.has(projectId)) out.set(projectId, { id, expiresAt });
  return out;
}

/** Un seul identifiant garde l'égalité simple ; plusieurs passent en un seul paramètre, sans limite de nombre. */
const parmi = (colonne: AnyPgColumn, ids: readonly string[]) => ids.length === 1 ? eq(colonne, ids[0]!) : sql`${colonne} = ANY(${sql.param([...ids])}::text[])`;

/**
 * Charge le projet si l'utilisateur y a l'accès demandé (`owner` par
 * défaut : le comportement historique, propriétaire seulement). `null`
 * sinon — sans distinguer absence et rôle insuffisant ; les routes qui
 * veulent répondre 403 passent par `projectOr404`.
 */
export async function loadOwnedProject(projectId: string, userId: string, need: ProjectNeed = "owner"): Promise<AccessibleProject | null> {
  const access = await loadProjectAccess(projectId, userId);
  return access && accessAllows(access, need) ? access : null;
}

export type OwnedProject = AccessibleProject;

/**
 * Aide commune des routeurs : 404 sans accès, 403 (avec motif) si le rôle ne
 * suffit pas, 423 si l'édition est réservée par quelqu'un d'autre (verrou
 * optionnel, « un seul éditeur actif » ; les lectures et commentaires
 * passent), sinon le projet avec le rôle.
 */
export async function projectOr404(req: Request, res: Response, need: ProjectNeed, cible?: CiblePortee): Promise<AccessibleProject | null> {
  const projectId = (req.params as Record<string, string>)["projectId"] ?? "";
  const access = await loadProjectAccess(projectId, req.user!.id);
  const refusal = projectAccessRefusal(access, req.user!.id, need, cible);
  if (refusal) {
    res.status(refusal.status).json(refusal.body);
    return null;
  }
  // Lu par la garde de position (`position-projet.ts`) : ce compte peut recevoir ce document tel quel.
  if (need === "export") res.locals["exportAccorde"] = true;
  return access;
}


/** Même verdict pour les routes historiques et les écritures relues sous transaction. */
export function projectAccessRefusal(access: AccessibleProject | null, userId: string, need: ProjectNeed, cible?: CiblePortee): { status: number; body: Record<string, unknown> } | null {
  if (!access) return { status: 404, body: { error: "not_found" } };
  if (access.role === "support" && !roleAllows("support", need)) return { status: 403, body: { ...(need === "export" ? SUPPORT_NO_EXPORT : SUPPORT_READ_ONLY), role: "support" } };
  if (!accessAllows(access, need) && !porteeAllows(access, need, cible)) return { status: 403, body: { error: "forbidden", message: FORBIDDEN_MESSAGE[need], role: access.role } };
  if (need === "modify" && estReferenceProtegee(access)) {
    return { status: 403, body: { error: "forbidden", motif: "reference-protegee", message: REFERENCE_PROTEGEE_MESSAGE, role: access.role } };
  }
  if (need === "write" || need === "modify" || need === "approve" || need === "publish") {
    const lock = activeLock(access);
    if (lock && lock.userId !== userId) return { status: 423, body: { error: "locked", message: lockedMessage(lock), lock } };
  }
  return null;
}
