/**
 * Journal d'audit de la gestion des comptes (table `audit_log`, append-only : ni UPDATE ni DELETE, déclencheurs SQL).
 *
 * Appelé avec la transaction de l'action tracée (`audit(tx, …)`) : l'entrée et l'action sont validées ou annulées
 * ensemble. Aucune adresse e-mail, aucun mot de passe, jeton ou code n'y est jamais écrit (D-5 : l'anonymisation
 * n'a rien à effacer ici) ; une adresse inconnue est tracée par son empreinte (`emailHash`).
 */
import { createHash } from "node:crypto";
import type { Request } from "express";
import { db } from "../db/client.js";
import { auditLog } from "../db/schema.js";

export type AuditAction =
  | "auth.login.succeeded"
  | "auth.login.failed"
  | "auth.login.locked"
  | "auth.login.mfa_failed"
  | "auth.logout"
  | "auth.password.changed"
  | "auth.password.reset_requested"
  | "auth.password.reset"
  | "auth.sessions.revoked"
  | "auth.mfa.enabled"
  | "auth.mfa.disabled"
  | "auth.mfa.recovery_used"
  | "auth.email.verified"
  | "auth.register"
  | "auth.register.requested"
  | "auth.register.existing_account"
  | "account.activated"
  | "account.export"
  | "account.deletion.requested"
  | "account.deletion.cancelled"
  | "account.anonymized"
  | "admin.user.role_changed"
  | "admin.user.self_control_changed"
  | "admin.user.suspended"
  | "admin.user.reactivated"
  | "admin.user.sessions_revoked"
  | "admin.user.deletion_requested"
  | "admin.user.deletion_cancelled"
  | "admin.user.anonymized_now"
  | "admin.user.promoted_by_script"
  // Catalogue des extensions (25 novembre 2026) : cible = l'extension ; métadonnées = version, réglage avant / après.
  | "admin.addon.updated"
  // Extensions installées (lot 3 du protocole) : cible = l'extension ; métadonnées = version, auteur, permissions.
  | "admin.addon.package.imported"
  | "admin.addon.package.removed"
  | "admin.addon.package.updated"
  // Bibliothèque d'éléments de la Planche (écart 8, 28.11.2026) : cible = le fichier archivé ; nom, empreinte, éléments.
  | "admin.bibliotheque.imported"
  | "admin.bibliotheque.bois_imported"
  | "admin.bibliotheque_matieres.imported"
  // Nuanciers de la Planche (F12, lot 3) : cible = le fichier archivé ; nom, empreinte, teintes ajoutées et refusées.
  | "admin.nuancier.imported"
  // Tables de classification de la Planche (F16, lot 4) : cible = la table ; nom, édition, empreinte, codes.
  | "admin.classification.imported"
  // Exigences BIM de la Planche (F16, lot 5) : cible = l'ensemble ; nom, édition, empreinte, exigences.
  | "admin.exigences.imported"
  // Fournisseurs de fonds de carte (T11-2) : cible = le fournisseur ; type, mode, actif, révision, nature du secret,
  // résultat d'un essai — jamais une valeur de secret ni une adresse de tuiles.
  | "admin.fournisseur_carte.created"
  | "admin.fournisseur_carte.updated"
  | "admin.fournisseur_carte.deleted"
  | "admin.fournisseur_carte.secret_set"
  | "admin.fournisseur_carte.secret_removed"
  | "admin.fournisseur_carte.tested"
  // Extensions du dépôt déposées en base au démarrage (28 novembre 2026) : acteur nul (la livraison) ; version, empreinte.
  | "platform.addon.package.deposited"
  | "invitation.created"
  | "invitation.resent"
  | "invitation.cancelled"
  | "invitation.accepted"
  | "invitation.declined"
  | "invitation.refused"
  | "support.granted"
  | "support.revoked"
  | "support.accessed"
  // Changements d'accès à un projet (écart E3, 2026-10-24) : cible = le projet ; métadonnées = membre visé, rôle et
  // export avant / après — jamais d'adresse.
  | "project.member.added"
  | "project.member.role_changed"
  | "project.member.export_changed"
  | "project.member.removed"
  | "project.member.left"
  | "project.ownership.transferred"
  // Audience d'un fil changée par son auteur ou le propriétaire (écart E1) : cible = le projet.
  | "comment.audience_changed"
  // Participants et équipe (Issue #262, phase 2) : cible = le projet ; métadonnées = identifiants (participation,
  // personne, organisation), statuts, rôles et noms de champs modifiés — jamais une adresse ni une coordonnée.
  | "participation.created"
  | "participation.updated"
  | "participation.status_changed"
  | "participation.role_assigned"
  | "participation.role_removed"
  // Phase 3 (invitations acceptées) : fiche liée au compte vérifié, participation activée par l'acceptation, échéance d'accès.
  | "participation.linked"
  | "participation.activated"
  | "participation.access_expiry_changed"
  // Représentant mandaté invité au projet (reliquat de la phase 5) : partie représentée posée à l'acceptation.
  | "participation.representation_recorded"
  | "person.contact_created"
  | "person.contact_erased"
  | "project.closed"
  | "project.reopened"
  // Studio 05, publication et remise (ASP-L14) : cible = le projet ; métadonnées = identifiants (étude, révision,
  // publication, décision), empreinte et états avant / après — jamais de texte de rapport.
  | "studio05.study.attached"
  | "studio05.publication.created"
  | "studio05.transmission.proposed"
  | "studio05.transmission.decided"
  // Organisations (phase 5, Issue #262) : cible = l'organisation ; métadonnées = identifiants (adhésion, groupe, gabarit,
  // mandat, projet), rôles et statuts avant / après — jamais d'adresse ni de nom de personne.
  | "organization.created"
  | "organization.updated"
  | "organization.status_changed"
  | "organization.membership.created"
  | "organization.membership.changed"
  | "organization.membership.ended"
  | "organization.group.created"
  | "organization.group.updated"
  | "organization.group.member_added"
  | "organization.group.member_removed"
  | "organization.template.created"
  | "organization.template.version_created"
  | "organization.template.applied"
  | "organization.mandate.proposed"
  | "organization.mandate.accepted"
  | "organization.mandate.declined"
  | "organization.mandate.cancelled"
  | "organization.mandate.ended"
  | "organization.project.participation_recorded"
  | "organization.project.owner_declared"
  // Revue externe (phase 4, Issue #262) : cible = le projet ; métadonnées = identifiants (paquet, affectation,
  // constat, publication), version, responsabilité, permissions, résultat ou décision — jamais d'adresse ni de texte.
  | "review.package.created"
  | "review.package.updated"
  | "review.package.deleted"
  | "review.package.shared"
  | "review.package.superseded"
  | "review.package.version_created"
  | "review.package.closed"
  | "review.recipient.recorded"
  | "review.assignment.created"
  | "review.assignment.accepted"
  | "review.assignment.revoked"
  | "review.finding.created"
  | "review.finding.rechecked"
  | "review.response.recorded"
  | "review.decision.recorded"
  // OP-6 (lot OP-AUTOCONTROLE) : approbation Studio, avec sa marque d'auto-contrôle.
  | "review.approval.recorded"
  | "mail.quota_exceeded"
  // Studio 06 ECO-L08b : publication figée d'une étude économique ; cible = l'étude ; publication, révision, empreinte.
  | "studio06.publication.created"
  // Studio 06 ECO-L08b-2 : proposition de transmission K5 (compte), décision de l'administrateur ; cible = l'étude.
  | "studio06.transmission.proposed"
  | "studio06.transmission.decided"
  // Assistant intégré de la Planche (F23.6, suivi de #877) : réglages de la plateforme (cible = réglages) et interdiction
  // par projet (cible = projet) ; avant et après, jamais de texte de demande.
  | "sandbox.assistant.settings_changed"
  | "sandbox.assistant.project_policy_changed"
  // Assistant intégré de la Planche (F23.6-Q) : acteur = le compte, cible = le projet ; métadonnées = Planche, service,
  // limite et fenêtre du quota — jamais de texte envoyé ni de sortie.
  | "account.assistant.generation"
  | "account.assistant.quota_exceeded";

export interface AuditEntry {
  actorId: string | null;
  action: AuditAction;
  target?: { type: "user" | "project" | "invitation" | "support_grant" | "session" | "mail" | "person" | "organization" | "addon" | "bibliotheque_fichier" | "classification_table" | "exigences_ensemble" | "fournisseur_carte" | "studio06_etude" | "sandbox_assistant_reglages"; id: string } | undefined;
  metadata?: Record<string, unknown> | undefined;
  ip?: string | null | undefined;
}

type Executor = Pick<typeof db, "insert">;

const FORBIDDEN_KEYS = /^(email|password|token|code|secret)$/i;

/** Garde-fou : une clé sensible dans les métadonnées est une erreur de programmation, jamais écrite. */
export function sanitizeAuditMetadata(metadata: Record<string, unknown> = {}): Record<string, unknown> {
  for (const key of Object.keys(metadata)) {
    if (FORBIDDEN_KEYS.test(key)) throw new Error(`audit: clé interdite dans les métadonnées (${key})`);
  }
  return metadata;
}

export function emailHash(email: string): string {
  return createHash("sha256").update(`fadi-audit:${email.trim().toLowerCase()}`).digest("hex").slice(0, 32);
}

export async function audit(executor: Executor, entry: AuditEntry): Promise<void> {
  await executor.insert(auditLog).values({
    actorId: entry.actorId,
    action: entry.action,
    targetType: entry.target?.type ?? null,
    targetId: entry.target?.id ?? null,
    metadata: sanitizeAuditMetadata(entry.metadata),
    ip: entry.ip ?? null,
  });
}

/** Adresse du client telle qu'Express la résout (`trust proxy` réglé par `TRUST_PROXY`). */
export function clientIp(req: Request): string | null {
  return req.ip ?? null;
}
