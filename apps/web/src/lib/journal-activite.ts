/**
 * Journal d'activité (Issue #262, phase 3 bis, OP-D13 (a)) : appels des trois vues filtrées par le serveur
 * (administration, « Mon historique », historique de la participation d'un projet) et libellés lisibles des actions.
 * Les libellés sont écrits en français et traduits à l'affichage par `en.json` (D-163). Pur hors des appels réseau.
 * Aucune de ces lectures n'est conservée hors ligne (`NON_PERSISTED_QUERIES`).
 */
import { apiRequest } from "./api";

export type ActorView =
  | { kind: "vous" }
  | { kind: "systeme" }
  | { kind: "administrateur" }
  | { kind: "autre" }
  | { kind: "compte"; id: string; email: string | null; displayName: string | null };

export type DetailValue = string | number | boolean | null;

export interface JournalEntry {
  id: number;
  at: string;
  action: string;
  family: string;
  actor: ActorView;
  target: { type: string | null; id: string | null } | null;
  projectId: string | null;
  details: Record<string, DetailValue>;
  subjects: Record<string, ActorView>;
  ip?: string | null;
}

export interface JournalPage {
  entries: JournalEntry[];
  nextCursor: number | null;
  projects: Record<string, { code: string; name: string }>;
  families?: string[];
  export?: { available: boolean; reason: string };
}

export interface AdminJournalFilters {
  actor?: string;
  action?: string;
  family?: string;
  targetType?: string;
  targetId?: string;
  from?: string;
  to?: string;
}

function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const journalApi = {
  admin: (f: AdminJournalFilters, before?: number) => apiRequest<JournalPage>(`/admin/audit${query({ ...f, before })}`),
  mine: (before?: number) => apiRequest<JournalPage>(`/auth/me/history${query({ before })}`),
  project: (projectId: string, family?: string, before?: number) =>
    apiRequest<JournalPage>(`/projects/${encodeURIComponent(projectId)}/journal${query({ family, before })}`),
};

// ---------------------------------------------------------------------------------------------------------------------
// Libellés (français ; traduits à l'affichage)
// ---------------------------------------------------------------------------------------------------------------------

export const ACTION_LABEL: Readonly<Record<string, string>> = {
  "auth.login.succeeded": "Connexion réussie",
  "auth.login.failed": "Connexion refusée",
  "auth.login.locked": "Compte verrouillé après des échecs de connexion",
  "auth.login.mfa_failed": "Code de double authentification refusé",
  "auth.logout": "Déconnexion",
  "auth.password.changed": "Mot de passe modifié",
  "auth.password.reset_requested": "Réinitialisation du mot de passe demandée",
  "auth.password.reset": "Mot de passe réinitialisé",
  "auth.sessions.revoked": "Sessions fermées",
  "auth.mfa.enabled": "Double authentification activée",
  "auth.mfa.disabled": "Double authentification désactivée",
  "auth.mfa.recovery_used": "Code de secours utilisé",
  "auth.email.verified": "Adresse confirmée",
  "auth.register": "Inscription",
  "auth.register.requested": "Inscription demandée (lien envoyé)",
  "auth.register.existing_account": "Inscription demandée avec l’adresse d’un compte existant",
  "account.activated": "Compte activé par invitation",
  "account.export": "Export des données personnelles",
  "account.deletion.requested": "Suppression du compte programmée",
  "account.deletion.cancelled": "Suppression du compte annulée",
  "account.anonymized": "Compte anonymisé",
  "admin.user.role_changed": "Rôle de plateforme modifié",
  "admin.user.suspended": "Compte suspendu",
  "admin.user.reactivated": "Compte réactivé",
  "admin.user.sessions_revoked": "Sessions révoquées par l’administration",
  "admin.user.deletion_requested": "Suppression programmée par l’administration",
  "admin.user.deletion_cancelled": "Suppression annulée par l’administration",
  "admin.user.anonymized_now": "Compte anonymisé par l’administration",
  "admin.user.promoted_by_script": "Promotion administrateur par le script d’exploitation",
  "admin.addon.updated": "Réglage d’une extension modifié",
  "admin.addon.package.imported": "Extension importée",
  "admin.addon.package.removed": "Extension retirée de la plateforme",
  "admin.addon.package.updated": "Réglage d'une extension ajoutée modifié",
  "admin.bibliotheque.imported": "Fichier de la bibliothèque d’éléments importé",
  "admin.bibliotheque_matieres.imported": "Fichier de la bibliothèque de matières importé",
  "admin.bibliotheque.bois_imported": "Fichier du catalogue bois importé",
  "admin.nuancier.imported": "Fichier de nuancier importé",
  "admin.classification.imported": "Table de classification importée",
  "admin.exigences.imported": "Ensemble d’exigences BIM importé",
  "admin.fournisseur_carte.created": "Fournisseur de cartes ajouté",
  "admin.fournisseur_carte.updated": "Fournisseur de cartes modifié",
  "admin.fournisseur_carte.deleted": "Fournisseur de cartes supprimé",
  "admin.fournisseur_carte.secret_set": "Clé d’un fournisseur de cartes posée",
  "admin.fournisseur_carte.secret_removed": "Clé d’un fournisseur de cartes retirée",
  "admin.fournisseur_carte.tested": "Fournisseur de cartes essayé",
  "platform.addon.package.deposited": "Extension du dépôt déposée par la livraison",
  "invitation.created": "Invitation envoyée",
  "invitation.resent": "Invitation renouvelée",
  "invitation.cancelled": "Invitation annulée",
  "invitation.accepted": "Invitation acceptée",
  "invitation.declined": "Invitation déclinée",
  "invitation.refused": "Invitation refusée par le contrôle",
  "support.granted": "Accès support accordé",
  "support.revoked": "Accès support révoqué",
  "support.accessed": "Accès support utilisé (consultation)",
  "project.member.added": "Membre ajouté au projet",
  "project.member.role_changed": "Rôle d’un membre changé",
  "project.member.export_changed": "Droit d’export d’un lecteur changé",
  "project.member.removed": "Membre retiré du projet",
  "project.member.left": "Membre parti du projet",
  "project.ownership.transferred": "Propriété du projet transférée",
  "comment.audience_changed": "Audience d’un fil changée",
  "mail.quota_exceeded": "Courriel écarté (quota atteint)",
  "account.assistant.generation": "Génération de l’assistant intégré (service externe)",
  "account.assistant.quota_exceeded": "Génération de l’assistant refusée (quota atteint)",
  "organization.created": "Organisation créée",
  "organization.updated": "Fiche d’organisation modifiée",
  "organization.status_changed": "Statut de l’organisation changé",
  "organization.membership.created": "Adhésion à une organisation créée",
  "organization.membership.changed": "Adhésion à une organisation modifiée",
  "organization.membership.ended": "Adhésion à une organisation terminée",
  "organization.group.created": "Groupe d’organisation créé",
  "organization.group.updated": "Groupe d’organisation modifié",
  "organization.group.member_added": "Personne ajoutée à un groupe",
  "organization.group.member_removed": "Personne retirée d’un groupe",
  "organization.template.created": "Gabarit d’équipe créé",
  "organization.template.version_created": "Nouvelle version d’un gabarit d’équipe",
  "organization.template.applied": "Gabarit d’équipe appliqué à un projet",
  "organization.mandate.proposed": "Mandat de représentant proposé",
  "organization.mandate.accepted": "Mandat de représentant accepté",
  "organization.mandate.declined": "Mandat de représentant décliné",
  "organization.mandate.cancelled": "Mandat de représentant annulé",
  "organization.mandate.ended": "Mandat de représentant terminé",
  "organization.project.participation_recorded": "Organisation enregistrée comme partie d’un projet",
  "organization.project.owner_declared": "Organisation déclarée partie propriétaire d’un projet",
  // Participants et équipe (phase 2).
  "participation.created": "Participation enregistrée",
  "participation.updated": "Participation modifiée",
  "participation.status_changed": "Statut d’une participation changé",
  "participation.role_assigned": "Rôle par portée attribué",
  "participation.role_removed": "Rôle par portée retiré",
  // Invitations acceptées (phase 3).
  "participation.linked": "Fiche liée au compte qui a accepté",
  "participation.activated": "Participation activée par une invitation acceptée",
  "participation.access_expiry_changed": "Échéance d’accès modifiée",
  // Représentant mandaté invité au projet (reliquat de la phase 5).
  "participation.representation_recorded": "Partie représentée enregistrée (représentant mandaté invité)",
  "person.contact_created": "Contact sans compte enregistré",
  "person.contact_erased": "Contact sans compte effacé",
  "project.closed": "Projet clos",
  "project.reopened": "Projet rouvert",
  // Studio 05, publication et remise (ASP-L14).
  "studio05.study.attached": "Étude de site rattachée au projet",
  "studio05.publication.created": "Révision d’une étude de site publiée pour le projet",
  "studio05.transmission.proposed": "Remise d’une étude de site au Parcours proposée",
  "studio05.transmission.decided": "Remise d’une étude de site au Parcours décidée par l’administrateur",
  // Studio 06, publication et remise (ECO-L08b), libellées depuis que le relevé des actions lit les chiffres.
  "studio06.publication.created": "Révision d’une étude économique publiée pour le projet",
  "studio06.transmission.proposed": "Remise d’une étude économique au Parcours proposée",
  "studio06.transmission.decided": "Remise d’une étude économique au Parcours décidée par l’administrateur",
  // Revue externe (phase 4).
  "review.package.created": "Paquet de revue préparé",
  "review.package.updated": "Paquet de revue modifié",
  "review.package.deleted": "Brouillon de paquet de revue supprimé",
  "review.package.shared": "Paquet de revue partagé (contenu figé)",
  "review.package.superseded": "Paquet de revue remplacé par une nouvelle version",
  "review.package.version_created": "Nouvelle version d’un paquet de revue préparée",
  "review.package.closed": "Paquet de revue clos",
  "review.recipient.recorded": "Destinataire de revue enregistré",
  "review.assignment.created": "Destinataire de revue invité",
  "review.assignment.accepted": "Invitation de revue acceptée",
  "review.assignment.revoked": "Accès de revue révoqué",
  "review.finding.created": "Constat de revue enregistré",
  "review.finding.rechecked": "Constat de revue recontrôlé",
  "review.response.recorded": "Réponse de relecture enregistrée",
  "review.decision.recorded": "Décision d’approbation enregistrée par la revue",
  // Lot OP-AUTOCONTROLE (OP-6).
  "review.approval.recorded": "Approbation enregistrée",
  "admin.user.self_control_changed": "Option « Auto-contrôle » modifiée",
  // Assistant intégré de la Planche (F23.6, suivi de #877).
  "sandbox.assistant.settings_changed": "Réglages de l’assistant de la Planche modifiés",
  "sandbox.assistant.project_policy_changed": "Assistant de la Planche autorisé ou interdit pour un projet",
};

/** Libellés d'une entrée marquée auto-contrôle (`details.selfControl === true`, OP-6). */
export const ACTION_LABEL_AUTO_CONTROLE: Readonly<Record<string, string>> = {
  "review.approval.recorded": "Approbation enregistrée (auto-contrôle)",
  "review.decision.recorded": "Décision d’approbation enregistrée par la revue (auto-contrôle)",
};

/** Libellé d'une entrée : celui de son action, marqué quand l'approbation est un auto-contrôle. */
export function entryActionLabel(e: Pick<JournalEntry, "action" | "details">): string {
  if (e.details["selfControl"] === true && ACTION_LABEL_AUTO_CONTROLE[e.action]) return ACTION_LABEL_AUTO_CONTROLE[e.action]!;
  return actionLabel(e.action);
}

export const FAMILY_LABEL: Readonly<Record<string, string>> = {
  auth: "Connexion et sécurité",
  account: "Compte",
  admin: "Administration",
  invitation: "Invitations",
  support: "Accès support",
  project: "Participation au projet",
  comment: "Commentaires",
  mail: "Courriels",
  participation: "Participations",
  person: "Personnes",
  review: "Revue externe",
  organization: "Organisations",
};

/** Libellé d'une action ; une action encore inconnue de l'interface (famille future) reste lisible par son code. */
export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? `Action non répertoriée : ${action}`;
}

export function familyLabel(family: string): string {
  return FAMILY_LABEL[family] ?? family;
}

export function actorLabel(a: ActorView): string {
  switch (a.kind) {
    case "vous": return "Vous";
    case "systeme": return "Système (aucun compte connecté)";
    case "administrateur": return "Un administrateur de la plateforme";
    case "autre": return "Un autre compte";
    case "compte":
      if (!a.email) return "Compte supprimé";
      return a.displayName ? `${a.displayName} (${a.email})` : a.email;
  }
}

/** Le libellé d'un compte est une donnée (nom, adresse) : à ne pas traduire. */
export const isAccountData = (a: ActorView) => a.kind === "compte" && !!a.email;

export const DETAIL_LABEL: Readonly<Record<string, string>> = {
  purpose: "finalité", role: "rôle", roleBefore: "rôle avant", roleAfter: "rôle après", canExport: "export",
  canExportBefore: "export avant", canExportAfter: "export après", audienceBefore: "audience avant", audienceAfter: "audience après",
  module: "module", hours: "durée (heures)", mfa: "double authentification", revokedSessions: "sessions fermées", count: "nombre",
  exceptCurrent: "sauf la session courante", remaining: "codes restants", reason: "motif", from: "ancienne valeur", to: "nouvelle valeur", status: "statut",
  sent: "courriel envoyé", unlocked: "déverrouillé", via: "voie", previousOwnerRoleAfter: "rôle de l’ancien propriétaire",
  replies: "réponses", path: "chemin consulté",
  accessExpiresAt: "échéance d’accès", invitationExpiresAt: "échéance de l’invitation", statusBefore: "statut avant", statusAfter: "statut après",
  wasActive: "déjà active", link: "liaison",
  selfControl: "auto-contrôle", revisionsAuteur: "révisions produites par l’approbateur", soumisParLui: "soumis par l’approbateur",
  type: "type", mode: "mode d’accès", actif: "actif", revision: "révision", nature: "nature du secret", resultat: "résultat de l’essai",
  planche: "planche de l’assistant", service: "service de l’assistant", limite: "limite du quota", fenetreMinutes: "fenêtre du quota (minutes)",
};

export const SUBJECT_LABEL: Readonly<Record<string, string>> = {
  memberId: "membre", adminId: "administrateur", fromOwnerId: "ancien propriétaire", toOwnerId: "nouveau propriétaire",
  previousOwnerId: "ancien propriétaire", newOwnerId: "nouveau propriétaire", userId: "compte",
};

const VALUE_LABEL: Readonly<Record<string, string>> = {
  lecteur: "lecteur", editeur: "éditeur", proprietaire: "propriétaire", equipe: "équipe", projet: "projet",
  project_participation: "participation à un projet", platform_account: "compte de la plateforme", totp: "code TOTP",
  recovery_code: "code de secours", user: "utilisateur", admin: "administrateur", collaboration: "Collaboration", studio: "Studio",
  "compte-existant": "compte existant",
  invitation: "invitation", contact: "contact", active: "active", suspendue: "suspendue", terminee: "terminée", remplacee: "remplacée",
  fiche: "fiche liée au compte", participation: "participation rattachée au compte",
};

/** Valeur lisible et indicateur « donnée à ne pas traduire » (code technique, chemin, nombre). */
export function detailValue(v: DetailValue): { text: string; raw: boolean } {
  if (v === null) return { text: "—", raw: false };
  if (typeof v === "boolean") return { text: v ? "oui" : "non", raw: false };
  if (typeof v === "number") return { text: String(v), raw: true };
  const known = VALUE_LABEL[v];
  return known ? { text: known, raw: false } : { text: v, raw: true };
}
