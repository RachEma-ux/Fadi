/**
 * Tâches de fond du processus API (docs/workstreams/users-management, phase 4) : envoi de la file de courriels toutes
 * les 5 s, et une fois par heure l'anonymisation des comptes dont la suppression a été demandée il y a 30 jours (D-5).
 *
 * Anonymisation (irréversible) : adresse remplacée par `deleted-<id>@invalid`, nom affiché « Compte supprimé », hachage
 * du mot de passe rendu inutilisable, double authentification, codes de secours, sessions et jetons supprimés ;
 * projets possédés **non partagés** supprimés, sauf ceux dont une publication ou une revue a été remise ; participations retirées ; commentaires et révisions conservés sous
 * « Compte supprimé ». Le journal d'audit garde l'identifiant, jamais l'adresse (il n'en contient pas).
 * Le travail personnel du compte (Planches, sites, cartes, études, réglages) est effacé dans la même transaction quand la
 * personne en a été prévenue et a eu ses 30 jours (`donnees-compte/effacement.ts`, migration 0134).
 * « Anonymiser maintenant » de la corbeille d'administration (UM-27) appelle la même `anonymiseAccountIn`, sans cet effacement.
 * La même boucle horaire efface les contacts sans compte dus (Issue #262, OP-2 : 2 ans après la clôture de tous leurs
 * projets, `runContactRetentionJob`).
 */
import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { accountTokens, atelierLocks, invitations, mailOutbox, people, projectComments, projectMembers, projects, sessions, studioAgentTokens, userRecoveryCodes, users } from "../db/schema.js";
import { runContactRetentionJob } from "./participants-db.js";
import { runStudioAccessRetentionJob } from "./studio-journal-acces.js";
import { contactRetentionEnabled } from "./participants.js";
import { relabelShareInviter, revokeSharesOfUser } from "./project-access-db.js";
import { audit } from "./audit.js";
import { processMailOutbox } from "./mailer/outbox.js";
import { nettoyageVolumes } from "./volumes-gc-app.js";
import * as clientBase from "../db/client.js";
import { configRetention, retentionActive, runRetentionTechnique } from "./retention-technique.js";
import { purgerOsm } from "./geodata/osm-retention.js";
import { surveillanceStudio, type SurveillanceStudio } from "./studio-surveillance.js";
import { anonymisationAt, anonymisedEmail, DELETED_LABEL, DELETION_GRACE_DAYS, effacementCompletLe, effacementMaintenu } from "./security/deletion.js";
import type { Tx } from "./admin-eligibility.js";
import { effacerCompte } from "./donnees-compte/effacement.js";
import { projectHasSharedReviewPackages } from "./reviews-core.js";
import { projectHasIssuedStudioPublications } from "./studio-publications.js";
import { purgerEtudesStudio05 } from "./studio05-purge.js";
import { effacerAuteurScenarios } from "./studio05-scenarios-auteur.js";
import { purgerEtudesStudio06 } from "./studio06-purge.js";

/** Auteur de l'anonymisation pour le journal : la tâche des 30 jours (système) ou « Anonymiser maintenant » (UM-27). */
export type AnonymisedBy = { actorId: null; action: "account.anonymized"; ip?: null } | { actorId: string; action: "admin.user.anonymized_now"; ip: string | null };

/** Anonymise un compte dû ; renvoie false si le compte possède encore un projet partagé (rien n'est alors modifié). */
export async function anonymiseAccount(userId: string, now = new Date()): Promise<boolean> {
  return db.transaction((tx) => anonymiseAccountIn(tx, userId, undefined, now));
}

/**
 * L'anonymisation elle-même, dans la transaction de l'appelant : la tâche des 30 jours et « Anonymiser maintenant »
 * (route d'administration, sous le verrou d'éligibilité) exécutent exactement ce code. Renvoie false sans rien modifier
 * si le compte est inconnu, déjà anonymisé, hors suppression programmée, possède encore un projet partagé, ou si les 30 jours
 * de l'avis d'effacement complet ne sont pas passés. Un administrateur qui agit tout de suite n'efface rien de plus ; si la
 * personne a demandé elle-même l'effacement complet, il reste dû à sa date (`effacerCompteFerme`).
 */
export async function anonymiseAccountIn(tx: Tx, userId: string, by: AnonymisedBy = { actorId: null, action: "account.anonymized" }, now = new Date()): Promise<boolean> {
  const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for("update");
  if (!user || user.status === "closed" || !user.deletionRequestedAt) return false;
  const effacementLe = effacementCompletLe(user);
  if (by.actorId === null && effacementLe && effacementLe > now) return false;
  // Projets verrouillés avant le contrôle : une invitation acceptée au même moment est vue, ou attend. Un projet transmis à
  // ce compte ensuite n'est pas dans la liste et reste.
  const siens = await tx.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, userId)).orderBy(projects.id).for("update");
  const shared = await tx.selectDistinct({ id: projects.id }).from(projects).innerJoin(projectMembers, eq(projectMembers.projectId, projects.id)).where(eq(projects.ownerId, userId));
  if (shared.length) return false;
  const oldEmail = user.email;
  // Une publication diffusée ou un paquet de revue partagé est entre d'autres mains : son projet reste, comme quand son
  // propriétaire veut le supprimer.
  const supprimables: string[] = [];
  for (const { id } of siens) if (!(await projectHasIssuedStudioPublications(tx, id)) && !(await projectHasSharedReviewPackages(tx, id))) supprimables.push(id);
  const deletedProjects = supprimables.length ? await tx.delete(projects).where(inArray(projects.id, supprimables)).returning({ id: projects.id }) : [];
  // ASP-L14a : études de site rattachées aux projets supprimés, effacées avec eux (migration 0116).
  await purgerEtudesStudio05(tx, deletedProjects.map((p) => p.id));
  // ECO-L08b-4 : études économiques rattachées aux projets supprimés, effacées avec eux (migration 0115).
  await purgerEtudesStudio06(tx, deletedProjects.map((p) => p.id));
  // ASP-L11 : identifiant de l'auteur effacé des reçus de scénarios, qui restent lisibles (migration 0125).
  await effacerAuteurScenarios(tx, userId);
  // Partages du compte retirés (participations terminées) — lot OP-PONT, `project_members` n'est plus qu'une vue.
  await revokeSharesOfUser(tx, userId);
  // Fiche de personne liée au compte (Issue #262) : fonction et coordonnées professionnelles effacées avec le compte.
  await tx.update(people).set({ displayName: null, jobTitle: null, workEmail: null, workPhone: null, updatedAt: new Date() }).where(eq(people.userId, userId));
  await relabelShareInviter(tx, oldEmail, DELETED_LABEL);
  await tx.update(projectComments).set({ authorEmail: DELETED_LABEL }).where(eq(projectComments.authorId, userId));
  // BD-6.4 (chantier base-donnees, constat S12) : copie de l'adresse dans un verrou fin transmis par ce compte.
  await tx.update(atelierLocks).set({ transmisPar: DELETED_LABEL }).where(eq(atelierLocks.transmisPar, oldEmail));
  await tx.execute(sql`UPDATE projects SET editing_lock = NULL WHERE editing_lock->>'userId' = ${userId}`);
  await tx.delete(userRecoveryCodes).where(eq(userRecoveryCodes.userId, userId));
  // Jetons d'agent de Studio : révoqués (ceux des projets supprimés partent avec eux ; aucun ne survit à l'anonymisation).
  await tx.update(studioAgentTokens).set({ revokedAt: new Date() }).where(and(eq(studioAgentTokens.userId, userId), isNull(studioAgentTokens.revokedAt)));
  await tx.delete(sessions).where(eq(sessions.userId, userId));
  await tx.delete(accountTokens).where(eq(accountTokens.userId, userId));
  await tx.update(invitations).set({ status: "cancelled", respondedAt: new Date() })
    .where(and(eq(invitations.status, "pending"), or(eq(invitations.invitedBy, userId), eq(invitations.email, oldEmail))));
  await tx.update(invitations).set({ email: anonymisedEmail(userId) }).where(eq(invitations.email, oldEmail));
  await tx.update(mailOutbox).set({ toAddress: anonymisedEmail(userId), payload: {}, status: sql`CASE WHEN ${mailOutbox.status} = 'pending' THEN 'skipped' ELSE ${mailOutbox.status} END` })
    .where(eq(mailOutbox.toAddress, oldEmail));
  const effacementComplet = by.actorId === null && effacementLe !== null;
  const maintenu = by.actorId !== null && effacementMaintenu(user);
  await tx.update(users).set({
    // L'avis ne vaut plus que s'il reste un effacement à faire, maintenant ou à sa date.
    ...(effacementComplet || maintenu ? {} : { effacementAnnonceLe: null }), effacementAvisId: null,
    email: anonymisedEmail(userId), displayName: DELETED_LABEL, passwordHash: "!anonymised", status: "closed", deletedAt: new Date(),
    totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null, notificationPreferences: null, atelierEnsembles: null, atelierEnsemblesAt: null,
    platformRole: "user", failedLoginCount: 0, lockedUntil: null,
  }).where(eq(users.id, userId));
  const lignesEffacees = effacementComplet ? await effacerCompte(tx, userId) : 0;
  await audit(tx, {
    actorId: by.actorId, action: by.action, target: { type: "user", id: userId }, ip: by.ip ?? null,
    metadata: { deletedProjects: deletedProjects.length, keptProjects: siens.length - supprimables.length, effacementComplet, lignesEffacees, ...(maintenu ? { effacementLe: effacementLe!.toISOString() } : {}), ...(by.actorId ? { scheduledFor: anonymisationAt(user.deletionRequestedAt).toISOString() } : {}) },
  });
  return true;
}

/** Efface, à la date promise, le travail d'un compte anonymisé plus tôt par un administrateur ; false si rien n'est dû. */
async function effacerCompteFerme(userId: string, now: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for("update");
    const le = user && user.status === "closed" && !user.effacementFaitLe ? effacementCompletLe(user) : null;
    if (!le || le > now) return false;
    const lignesEffacees = await effacerCompte(tx, userId);
    await audit(tx, { actorId: null, action: "account.work_erased", target: { type: "user", id: userId }, metadata: { lignesEffacees } });
    return true;
  });
}

/** Comptes dus : suppression demandée depuis 30 jours ou plus. `now` est injectable (horloge simulée des recettes). */
export async function runDeletionJob(now = new Date()): Promise<{ anonymised: number; blocked: number; erased?: number }> {
  const limite = new Date(now.getTime() - DELETION_GRACE_DAYS * 24 * 3_600_000);
  const due = await db.select({ id: users.id }).from(users)
    .where(and(isNotNull(users.deletionRequestedAt), ne(users.status, "closed"), lte(users.deletionRequestedAt, limite), or(isNull(users.effacementAnnonceLe), lte(users.effacementAnnonceLe, limite))));
  let anonymised = 0, blocked = 0;
  const echecs: string[] = [];
  // Un compte qui échoue reste entier et sera repris au passage suivant ; il n'arrête pas les autres.
  for (const { id } of due) {
    try { (await anonymiseAccount(id, now)) ? anonymised++ : blocked++; } catch (err) { echecs.push(`${id} : ${(err as Error).message}`); }
  }
  const promis = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.status, "closed"), isNull(users.effacementFaitLe), lte(users.effacementAnnonceLe, limite), gte(users.effacementAnnonceLe, users.deletionRequestedAt)));
  let erased = 0;
  for (const { id } of promis) {
    try { if (await effacerCompteFerme(id, now)) erased++; } catch (err) { echecs.push(`${id} : ${(err as Error).message}`); }
  }
  if (echecs.length) throw new Error(`${echecs.length} ${echecs.length > 1 ? "comptes non traités" : "compte non traité"} sur ${due.length + promis.length} : ${echecs.join(" ; ")}`);
  return { anonymised, blocked, ...(erased ? { erased } : {}) };
}

/** Démarre les boucles de fond ; renvoie l'arrêt (tests, arrêt propre). */
/** Périodes des boucles de fond (ms), déclarées aussi à la surveillance d'exploitation (R.5-03). */
export const PERIODE_COURRIELS_MS = 5_000;
export const PERIODE_HORAIRE_MS = 3_600_000;

export function startAccountWorkers(log: (line: string) => void = (l) => console.log(l), s: SurveillanceStudio = surveillanceStudio): () => void {
  // Chaque boucle est déclarée à la surveillance : succès et échecs comptés, règle « worker.echec » (R.5-03).
  s.declarerWorker("mail_outbox", PERIODE_COURRIELS_MS);
  // BD-6.1 : purge des données techniques, active seulement si des durées sont fournies (registre de traitement).
  const retention = configRetention();
  for (const nom of ["account_deletion_job", "studio_access_retention_job", "geodata_osm_retention_job", ...(contactRetentionEnabled() ? ["contact_retention_job"] : []), ...(retentionActive(retention) ? ["retention_technique_job"] : [])]) s.declarerWorker(nom, PERIODE_HORAIRE_MS);
  let busy = false;
  const mail = setInterval(() => {
    if (busy) return;
    busy = true;
    processMailOutbox().then(() => s.workerReussi("mail_outbox"), (err: unknown) => { s.workerEchoue("mail_outbox", err); log(JSON.stringify({ level: "error", message: "mail_outbox", detail: (err as Error).message })); })
      .finally(() => { busy = false; });
  }, PERIODE_COURRIELS_MS);
  const deletion = async () => {
    try {
      const r = await runDeletionJob();
      s.workerReussi("account_deletion_job");
      if (r.anonymised || r.blocked || r.erased) log(JSON.stringify({ level: "info", message: "account_deletion_job", ...r }));
    } catch (err) { s.workerEchoue("account_deletion_job", err); log(JSON.stringify({ level: "error", message: "account_deletion_job", detail: (err as Error).message })); }
    if (retentionActive(retention)) {
      try {
        const r = await runRetentionTechnique(clientBase.pool, retention);
        s.workerReussi("retention_technique_job");
        if (r.sessions || r.jetons || r.courriels || r["studio-jobs"]) log(JSON.stringify({ level: "info", message: "retention_technique_job", ...r }));
      } catch (err) { s.workerEchoue("retention_technique_job", err); log(JSON.stringify({ level: "error", message: "retention_technique_job", detail: (err as Error).message })); }
    }
    // Volumes (BD-1.3, BD-6.3) : passage horaire du ramasse-miettes, hors requête ; il reprend aussi les volumes des
    // projets supprimés par l'anonymisation. Un échec est journalisé par le planificateur et ne supprime rien.
    await nettoyageVolumes.executerMaintenant();
    // Journal d'accès Studio (TR-EX-046) : événements au-delà de la durée de conservation (12 mois par défaut) purgés,
    // chaque purge datée dans `studio_access_purges` ; le journal des publications n'est jamais touché.
    try {
      const p = await runStudioAccessRetentionJob(new Date(), process.env, log);
      s.workerReussi("studio_access_retention_job");
      if (p.supprimes) log(JSON.stringify({ level: "info", message: "studio_access_retention_job", supprimes: p.supprimes, limite: p.limite.toISOString() }));
    } catch (err) { s.workerEchoue("studio_access_retention_job", err); log(JSON.stringify({ level: "error", message: "studio_access_retention_job", detail: (err as Error).message })); }
    // GEO-OSM : journal des requêtes au fournisseur (30 jours) et cache des mailles (90 jours), durées fixes de la migration 0126.
    try {
      const o = await purgerOsm(clientBase.pool);
      s.workerReussi("geodata_osm_retention_job");
      if (o.requetes || o.mailles) log(JSON.stringify({ level: "info", message: "geodata_osm_retention_job", ...o }));
    } catch (err) { s.workerEchoue("geodata_osm_retention_job", err); log(JSON.stringify({ level: "error", message: "geodata_osm_retention_job", detail: (err as Error).message })); }
    // Contacts sans compte (Issue #262, OP-D9 / OP-2) : effacés 2 ans après la clôture de tous leurs projets — seulement
    // si l'effacement automatique est activé (OP-4, réserve juridique).
    if (!contactRetentionEnabled()) return;
    try {
      const c = await runContactRetentionJob();
      s.workerReussi("contact_retention_job");
      if (c.erased) log(JSON.stringify({ level: "info", message: "contact_retention_job", ...c }));
    } catch (err) { s.workerEchoue("contact_retention_job", err); log(JSON.stringify({ level: "error", message: "contact_retention_job", detail: (err as Error).message })); }
  };
  const daily = setInterval(deletion, PERIODE_HORAIRE_MS);
  void deletion();
  mail.unref(); daily.unref();
  return () => { clearInterval(mail); clearInterval(daily); nettoyageVolumes.arreter(); };
}
