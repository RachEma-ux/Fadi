import type {
  StudioDifferenceDocuments, StudioDocument, StudioDossierConception, StudioEnvelope, StudioFeuilleComposeeDefinition, StudioPhaseWorkflow, StudioSheetTitleBlock, StudioVueDocumentaire,
} from "@parcours/atelier-model";
import type { AbsentConversion, CodeRefusDalleP118, CodeRefusPoteauP118, RapportDallesP118, RapportFacadeP118, RapportLocauxP118, RapportPoteauxP118 } from "@parcours/atelier-model/studio-exemples";
import { signalDuCompte } from "./envois-du-compte";
/**
 * Client HTTP minimal vers `apps/api`. Toujours `credentials: "include"`
 * (cookie de session httpOnly) ; jamais de jeton stocké en `localStorage`
 * (surface XSS inutile pour une session qui peut vivre dans un cookie).
 */
import type { Point2, SiteZoning } from "@parcours/core-geometry";
import type {
  BuildingCase,
  BuildingHypothesis,
  BuildingReference,
  CheckStatus,
  DerivedQuantities,
  GeographicCoordinate,
  ProgrammeCase,
  ProgrammeFieldConflict,
  ProgrammeModelLinkRow,
  ProgrammeScenarioRow,
  ProgrammeTotals,
  SiteObservations,
  SiteZoningGeographic,
  StepResults,
  StructureStatement,
  SurfaceTransfer,
  TraceableCheck,
} from "@parcours/domain-model";

import { GATEWAY_STATUSES, isNetworkError, reachability } from "./reachability";
import { LANGUE, type Langue } from "./i18n";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    /** Message lisible renvoyé par le serveur (règles Harmonie, validation), s'il existe. */
    public readonly serverMessage: string | null = null,
    /** Corps complet de la réponse d'erreur (ex. valeur courante lors d'un conflit 409). */
    public readonly body: unknown = null,
    /** Délai demandé par le serveur avant un nouvel essai (`Retry-After`, en secondes), s'il en donne un. */
    public readonly attendreSecondes: number | null = null,
  ) {
    super(serverMessage ?? code);
  }
}

/**
 * BD-7.4 (chantier base-donnees, constat A5) : un 401 `authentication_required` reçu en cours de session (session
 * expirée, révoquée, mot de passe changé, compte suspendu) est signalé ici, quel que soit l'appelant (requêtes,
 * mutations, file de l'Atelier) ; `auth-context` purge alors l'appareil comme à la déconnexion. Les autres 401
 * (`invalid_credentials`, `invalid_code`, `mfa_session_expired` : échecs de connexion) ne disent pas « session perdue ».
 */
const ecouteursSessionPerdue = new Set<(err: ApiError) => void>();
export function ecouterSessionPerdue(f: (err: ApiError) => void): () => void {
  ecouteursSessionPerdue.add(f);
  return () => { ecouteursSessionPerdue.delete(f); };
}
export function estSessionPerdue(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 401 && err.code === "authentication_required";
}

/** `Retry-After` en secondes ; une date ou un texte illisible ne donne pas de délai inventé. */
export function delaiDemande(entete: string | null): number | null {
  if (entete === null || !/^\d{1,5}$/.test(entete.trim())) return null;
  return Number(entete);
}

/**
 * L'étude est occupée par une autre écriture (503 `etude_occupee`) : le serveur répond et n'a rien écrit. Ce n'est pas une
 * panne : les écritures ne passent pas en pause, la demande se refait telle quelle.
 */
export const estEtudeOccupee = (err: unknown): err is ApiError => err instanceof ApiError && err.code === "etude_occupee";
/** Demandes refaites d'office quand l'étude est occupée, et attente entre deux ; ensuite le message du serveur s'affiche. */
const REPRISES_OCCUPEE = 2;
const PAUSE_OCCUPEE_MS = 5_000;

/** `reprises` : à zéro quand l'appelant a sa propre file (Atelier). Une demande ne se refait jamais sous un autre compte. */
export async function request<T>(path: string, init?: RequestInit, reprises = REPRISES_OCCUPEE): Promise<T> {
  const compte = signalDuCompte();
  for (let reste = reprises; ; reste--) {
    try {
      return await demander<T>(path, init);
    } catch (err) {
      if (!estEtudeOccupee(err) || reste <= 0 || init?.signal?.aborted) throw err;
      await new Promise((r) => setTimeout(r, PAUSE_OCCUPEE_MS));
      if (compte.aborted) throw err;
    }
  }
}

async function demander<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch (err) {
    // Pas de réponse du tout : le serveur est déclaré injoignable (les écritures passent en attente, une sonde relit /health).
    if (isNetworkError(err)) reachability.markUnreachable();
    throw err;
  }
  const occupee = res.status === 503 ? await lireEtudeOccupee(res) : null;
  if (occupee) {
    reachability.markReachable();
    throw occupee;
  }
  if (GATEWAY_STATUSES.has(res.status)) {
    // Un relais répond à la place du serveur (tunnel fermé, API arrêtée) : même traitement qu'une absence de réponse.
    reachability.markUnreachable();
    throw new TypeError(`Serveur injoignable (${res.status})`);
  }
  reachability.markReachable();
  if (res.status === 204) {
    return undefined as T;
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : null) ?? `http_${res.status}`;
    const message = body && typeof body === "object" && "message" in body ? String((body as { message: unknown }).message) : null;
    const err = new ApiError(res.status, code, message, body, delaiDemande(res.headers.get("retry-after")));
    if (estSessionPerdue(err)) for (const f of [...ecouteursSessionPerdue]) { try { f(err); } catch { /* un écouteur ne bloque pas l'erreur */ } }
    throw err;
  }
  return body as T;
}
async function lireEtudeOccupee(res: Response): Promise<ApiError | null> {
  const corps = (await res.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
  return corps?.error === "etude_occupee" ? new ApiError(res.status, "etude_occupee", typeof corps.message === "string" ? corps.message : null, corps) : null;
}
/** Même appel, pour les modules d'API voisins (journal d'activité, `lib/journal-activite.ts`). */
export { request as apiRequest };

export interface CurrentUser {
  id: string;
  email: string;
  /** Nom affiché choisi dans Paramètres (« Bonjour … », initiales) ; null tant que rien n'est saisi. */
  displayName: string | null;
  /** Rôle plateforme (gestion des comptes) : `admin` voit l'entrée « Administration » ; le serveur reste seul juge. */
  platformRole?: "user" | "admin";
  status?: "active" | "suspended" | "closed";
  mfaEnabled?: boolean;
  /** Cette session a prouvé la double authentification (connexion avec le code, ou activation depuis elle). */
  mfaVerified?: boolean;
  emailVerified?: boolean;
  /** Administrateur ET administration activée sur ce serveur (`FADI_ADMIN_ENABLED`) : montre les écrans d'administration. */
  adminEnabled?: boolean;
}

/** Aperçu conceptuel (`GET …/design-review/apercu`) : axonométrie éclatée dessinée depuis les polygones réels ; `svg` null sans modèle. */
export interface ConceptPreview {
  svg: string | null;
  /** Plan compact du niveau de référence (RDC ou premier niveau), sans texte ; null sans modèle. */
  plan: string | null;
  planLevel: string | null;
  levels: number;
  rooms: number;
  walls: number;
  nativeHash: string;
  generatedAt: string;
  /** Validation technique, distincte de l'avancement du Parcours (bilan du bâtiment conçu). */
  validation: { issues: number; priorityIssues: number; auditGaps: number; auditToDocument: number; reviewedAt: string | null; reviewStale: boolean; modelRevision: number };
}

export interface Project {
  /** Position du terrain retirée par le serveur : compte sans droit d’export. */
  positionMasquee?: true;
  id: string;
  ownerId: string;
  code: string;
  name: string;
  modelRevision: number;
  /** Provenance d'un exemple importé (jamais effacée) et son mode : référence protégée ou copie de travail. */
  sourceExampleId?: string | null;
  exampleMode?: "reference" | "editable" | null;
  /** Votre rôle sur ce projet, décidé par le serveur à chaque requête (`proprietaire` pour vos projets). */
  role?: ProjectRole;
  /** Adresse du propriétaire (liste des projets : distingue les projets partagés). */
  ownerEmail?: string;
  /** Partie propriétaire déclarée (OP-D1 a) : identité seule, aucun droit ; `youAreMember` ouvre le renvoi vers son espace. */
  owningOrganization?: { id: string; name: string; kind: string | null; status: "active" | "suspendue" | "close"; youAreMember?: boolean } | null;
  /** Réservation d'édition en cours (verrou optionnel « un seul éditeur actif »), null si libre ou expirée. */
  editingLock?: EditingLock | null;
  /** Accès support (rôle `support`) : échéance de l'accès accordé par le propriétaire. */
  supportExpiresAt?: string;
  /** « Documents de base intégrés » d'un projet issu de l'exemple : les fichiers du prototype retrouvés parmi les sources des étapes. */
  baseDocuments?: { caption: string; files: { id: string; stepNumber: number; name: string; type: string; size: number; note: string }[] } | null;
  createdAt: string;
  updatedAt: string;
}

/** Planning métier R2 : indépendant des statuts et formulaires Parcours. */
export interface ProjectPlanningStep {
  startDate: string | null;
  endDate: string | null;
  responsible: string;
  nextAction: string;
}
export type ProjectPlanningSteps = Record<string, ProjectPlanningStep>;
export interface ProjectPlanningBaseline {
  version: number;
  steps: ProjectPlanningSteps;
  sourceRevision: number;
  createdAt: string;
  createdBy: string | null;
}
export interface ProjectPlanning {
  projectId: string;
  revision: number;
  steps: ProjectPlanningSteps;
  updatedAt: string | null;
  updatedBy: string | null;
  baseline: ProjectPlanningBaseline | null;
}
export type ProjectPlanningInput = ProjectPlanningStep & { expectedRevision: number };

export interface NotificationItem {
  id: string;
  at: string;
  kind: "acces" | "commentaire" | "reservation" | "modification" | "verrou" | "peremption" | "commentaire-studio" | "message" | "demande" | "revue";
  projectId: string;
  projectCode: string;
  projectName: string;
  stepNumber: number | null;
  /** Variante Studio commentée (`commentaire-studio` seulement). */
  studio?: { studyId: string; variantId: string };
  /** Paquet de revue externe (`revue` seulement, phase 4). */
  review?: { packageId: string };
  /** Invitation de projet en attente pour vous (phase 3) : à accepter ou décliner. */
  invitation?: { id: string; role: MemberRole; expiresAt: string };
  /** Mandat de représentant terminé (reliquat de la phase 5) : participation conservée, à revoir. */
  mandate?: { mandateId: string; participationId: string };
  /** Conversation ou demande de précision visée (Communication : `message`, `demande`). */
  com?: { conversationId?: string; demandeId?: string };
  text: string;
  /** Postérieure à votre dernière consultation. */
  unread: boolean;
}

export interface NotificationsView {
  seenAt: string | null;
  items: NotificationItem[];
  /** Notifications retirées par vos préférences (types masqués, projets en sourdine). */
  masquees?: number;
}

export type NotificationKind = NotificationItem["kind"];

/** Préférences de notification du compte (serveur) : types masqués et projets mis en sourdine. */
export interface NotificationPreferencesView {
  typesMasques: NotificationKind[];
  projetsMuets: string[];
  /** Tous les types calculés par le serveur, dans l'ordre d'affichage. */
  types: NotificationKind[];
  /** Code et nom des projets muets encore accessibles. */
  projets: { id: string; code: string; name: string }[];
}

export interface EditingLock {
  userId: string;
  email: string;
  since: string;
  expiresAt: string;
}

/**
 * Rôles du partage (`lib/owned-project.ts` de l'API) : lecteur lit et commente, éditeur modifie, propriétaire partage et
 * supprime ; `support` = administrateur de la plateforme muni d'un accès support accordé par le propriétaire (D-2) :
 * lecture seule, ni commentaire, ni export.
 */
export type ProjectRole = "proprietaire" | "editeur" | "lecteur" | "support";
export type MemberRole = "editeur" | "lecteur";

export const ROLE_LABEL: Record<ProjectRole, string> = { proprietaire: "propriétaire", editeur: "éditeur", lecteur: "lecteur", support: "accès support (lecture seule)" };

/** Le rôle permet-il de commenter ? (l'accès support est en lecture seule, sans commentaire.) */
export function canComment(role: ProjectRole | undefined): boolean {
  return role !== "support";
}

/** Le rôle permet-il de modifier le projet ? (`undefined` = projet lu avant le partage : propriétaire.) */
export function canWrite(role: ProjectRole | undefined): boolean {
  return role === undefined || role === "proprietaire" || role === "editeur";
}

export interface ProjectMember {
  userId: string;
  email: string;
  role: MemberRole;
  /** Le membre peut exporter : toujours pour un éditeur ; pour un lecteur, si le propriétaire l'a accordé (écart E2). */
  canExport: boolean;
  invitedBy: string;
  createdAt: string;
  /** Échéance de l'accès (phase 3) ; `accessExpired` : passée, plus aucun accès. */
  accessExpiresAt?: string | null;
  accessExpired?: boolean;
}

/** Observation ou tâche Studio dont le responsable n'a plus accès au projet (écart E6), à réattribuer explicitement. */
export interface ResponsabiliteOrpheline {
  nature: "observation" | "tache";
  id: string;
  libelle: string;
  responsable: { id: string; email: string };
  statut: string;
  studyId: string;
  variantId: string;
  observationId: string;
}

export interface MembersView {
  owner: { userId: string; email: string };
  you: { userId: string; role: ProjectRole };
  members: ProjectMember[];
  /** Invitations en attente — propriétaire seulement ; `awaiting` : acceptation par un compte existant, ou création du compte. */
  invitations?: (InvitationView & { awaiting?: "acceptation" | "creation-compte" })[];
  /** Comptes qui voient la position du terrain, et par quel droit — propriétaire seulement. */
  voientPosition?: { email: string; par: "concepteur" | "export" | "documents" }[];
  /** Responsabilités d'anciens participants à réattribuer (E6) — propriétaire seulement. */
  aReattribuer?: ResponsabiliteOrpheline[];
}

// --- Gestion des comptes (docs/workstreams/users-management) -------------------------------------------------------

export type InvitationStatus = "pending" | "accepted" | "declined" | "expired" | "cancelled";
export interface InvitationView {
  id: string;
  purpose: "platform_account" | "project_participation" | "organization_membership" | "review_package";
  /** Inscription libre (Issue #425) : lien demandé par la personne elle-même. */
  selfSignup?: boolean;
  email: string;
  status: InvitationStatus;
  expiresAt: string;
  accessExpiresAt: string | null;
  createdAt: string;
  projectId: string | null;
  projectName: string | null;
  projectRole: MemberRole | null;
  invitedBy: string;
  /** Finalité `organization_membership` (organisations, phase 5) : organisation, rôle et fonction proposés. */
  organizationId?: string | null;
  organizationName?: string | null;
  organizationRole?: OrganizationRole | null;
  organizationJobTitle?: string | null;
  /** Finalité `review_package` (phase 4) : paquet visé, projet, responsabilité — le paquet seul, aucun accès au projet. */
  reviewPackage?: { id: string; title: string; version: number; projectLabel: string; responsibility: string } | null;
  /** Finalité `project_participation` (phase 3) : participation visée et rôles proposés par portée. */
  participationId?: string | null;
  roles?: ProposedRole[] | null;
  /** Invitation d'un représentant mandaté (reliquat de la phase 5) : mandat d'origine et organisation représentée. */
  mandateId?: string | null;
  representedOrganizationName?: string | null;
}
// --- Invitations de projet liées à une participation (Issue #262, phase 3) ----------------------------------------------
export type RoleScope = "projet" | "etude" | "variante" | "revision" | "documents";
export interface ProposedRole { role: BusinessRole; scopeType: RoleScope; scopeId: string | null }
export interface InvitationInput {
  email: string; roles: { role: BusinessRole; scopeType?: RoleScope; scopeId?: string | null }[]; participationId?: string | null; displayName?: string | null;
  accessExpiresAt?: string | null; invitationDays?: number;
}
/** Invitation d'un représentant mandaté (reliquat de la phase 5) : l'adresse vient de son compte, jamais saisie. */
export type MandateInvitationInput = Omit<InvitationInput, "email" | "participationId" | "displayName">;
export interface RepresentativeRef { mandateId: string; name: string | null; organization: { id: string; name: string } }
export interface InvitationPreview {
  /** null pour l'invitation d'un représentant mandaté : son adresse n'est pas montrée. */
  email: string | null; accountExists: boolean;
  representative?: RepresentativeRef;
  target: { kind: "membre"; participationId: string | null } | { kind: "participation"; participationId: string; status: "contact" | "active" } | { kind: "nouvelle-fiche" };
  pendingInvitation: { id: string; expiresAt: string } | null; roles: ProposedRole[]; baseRole: MemberRole;
  access: { role: "proprietaire" | "editeur" | "lecteur"; canExport: boolean; canApprove: boolean; canPublish: boolean } | null;
  narrowScopes: ProposedRole[]; invitationExpiresAt: string; accessExpiresAt: string | null; warnings: string[]; blocking: string | null;
}
export interface ReceivedInvitation {
  id: string; projectId: string; projectCode: string; projectName: string; invitedBy: string; baseRole: MemberRole; roles: ProposedRole[];
  createdAt: string; expiresAt: string; accessExpiresAt: string | null;
  /** Invitation d'un représentant mandaté : l'organisation que la participation représentera. */
  representedOrganizationName?: string | null;
}
export interface AcceptedInvitation {
  accepted: boolean; projectId: string | null; organizationId?: string | null; participationId?: string | null;
  pendingWork?: { openObservations: number; openTasks: number }; replay?: boolean; reviewPackageId?: string | null;
}
/** Réponse d'un envoi : `link` présent seulement quand le courriel n'a pas pu partir (lien à transmettre soi-même, D-1). */
export interface MailOutcome { queued: boolean; reason: string | null; link?: string }
export interface InvitationCreated { invitation: InvitationView; resent: boolean; mail: MailOutcome; accountExists?: boolean; participationId?: string; representative?: RepresentativeRef }
export type InvitationRefusal = "not_found" | "expired" | "already_accepted" | "declined" | "cancelled" | "wrong_account" | "inviter_not_authorized" | "account_inactive"
  | "identity_conflict" | "wrong_person" | "participation_unavailable" | "access_expired" | "roles_invalid" | "mandate_ended" | "email_unverified";
export interface InvitationLookup { invitation: InvitationView; accountExists: boolean; signedInAs: string | null; refusal: InvitationRefusal | null; message: string | null }
export type LoginResult = { mfaRequired: true; expiresAt: string } | (CurrentUser & { mfaRequired?: undefined });
export interface AccountSession { id: string; current: boolean; createdAt: string; lastSeenAt: string; expiresAt: string; absoluteExpiresAt: string | null; userAgent: string | null; ip: string | null }
export interface MfaStatus { enabled: boolean; recoveryCodesRemaining: number; required: boolean }
export interface MfaSetup { otpauthUri: string; secret: string; qrSvg: string }
export type AdminStatus = "active" | "suspended" | "closed" | "locked" | "deletion_pending";
export interface AdminUser {
  id: string; email: string; displayName: string | null; platformRole: "user" | "admin"; status: AdminStatus; createdAt: string; lastLoginAt: string | null;
  emailVerified: boolean; mfaEnabled: boolean; deletionRequestedAt: string | null; projectsCount: number;
  /** OP-6 : option « Auto-contrôle » (activée par défaut : approbation d'un dossier produit permise et marquée). */
  selfControlAllowed: boolean;
}
export interface AdminUsersPage { users: AdminUser[]; total: number; page: number; pageSize: number }
/** `hideTest` : comptes de test des recettes (domaines réservés) masqués par le serveur (UM-31). */
export interface AdminUsersFilters { q?: string; status?: AdminStatus | ""; role?: "user" | "admin" | ""; page?: number; pageSize?: number; hideTest?: boolean }
/** Corbeille (UM-27) : compte en suppression programmée, restaurable jusqu'à son anonymisation. `status` = statut antérieur. */
export interface AdminTrashItem {
  id: string; email: string; displayName: string | null; platformRole: "user" | "admin"; status: "active" | "suspended";
  deletionRequestedAt: string; anonymisationAt: string; sharedProjects: number;
  requestedBy: { kind: "user" | "admin"; actorId: string | null; actorEmail: string | null } | null;
}
export interface AdminAuditEntry { id: number; action: string; actorId: string | null; targetType: string | null; targetId: string | null; metadata: Record<string, unknown>; ip: string | null; createdAt: string }
export interface AdminUserDetail {
  user: AdminUser;
  /** Seul administrateur GeoData au compte actif : averti avant de le suspendre ou de le supprimer. */
  geodataLastAdmin?: boolean;
  projects: { id: string; code: string; name: string; role: ProjectRole }[];
  sessions: { id: string; createdAt: string; lastSeenAt: string; userAgent: string | null; ip: string | null }[];
  supportGrants: { id: string; projectId: string; code: string; expiresAt: string; revokedAt: string | null; purpose: string }[];
  audit: AdminAuditEntry[];
}
export interface SupportGrant { id: string; adminId: string; adminEmail: string | null; adminName: string | null; purpose: string; grantedAt: string; expiresAt: string; revokedAt: string | null; active: boolean; lastAccessAt: string | null }
export type SupportGrantsView =
  | { you: "owner"; grants: SupportGrant[]; admins: { id: string; email: string; displayName: string | null }[]; maxHours: number }
  | { you: "support"; grant: SupportGrant };

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

// --- Organisations (phase 5, Issue #262) : espace d'organisation, sans aucun droit de projet ---------------------------
export type OrganizationRole = "administrateur" | "membre";
export type OrganizationStatus = "active" | "suspendue" | "close";
export type MembershipStatus = "active" | "suspendue" | "terminee";
export type MandateStatus = "propose" | "actif" | "refuse" | "annule" | "termine";
/** `garder` : gardien du contenu (écart E10), responsabilité déclarée sans droit. */
export type TeamResponsibility = "diriger" | "produire" | "coordonner" | "verifier" | "approuver" | "diffuser" | "garder";
export type BusinessRole = "lecteur" | "concepteur" | "relecteur" | "coordinateur" | "approbateur" | "diffuseur";
export interface Organization { id: string; name: string; kind?: string | null; details?: string | null; status: OrganizationStatus; createdAt?: string; updatedAt?: string }
export interface MembershipSelf { membershipId: string; role: OrganizationRole; jobTitle: string | null; status: MembershipStatus; startsOn: string; endsOn: string | null }
export interface OrganizationCapabilities { summary: boolean; read: boolean; manage: boolean; changeStatus: boolean; refusal: string | null }
export interface OrganizationMandate {
  id: string; organizationId: string; projectId: string; projectName: string | null; membershipId: string; responsibilities: TeamResponsibility[];
  status: MandateStatus; startsOn: string | null; endsOn: string | null; endReason: string | null; replacesMandateId: string | null; note: string | null;
  proposedAt: string; respondedAt: string | null; endedAt: string | null; organizationName?: string; representativeName?: string | null;
  /**
   * Onglet Projets, administrateurs seuls (reliquat de la phase 5) : état côté projet du représentant — non invité,
   * invitation en attente, participation active, terminée. Lecture seule ; null pour les autres membres.
   */
  projectSide?: "non_invite" | "invitation_en_attente" | "participation_active" | "terminee" | null;
}
export interface OrganizationDetail { organization: Organization; you: MembershipSelf & { can: OrganizationCapabilities }; administrators: { membershipId: string; name: string | null }[] }
export interface DirectoryMember {
  membershipId: string; personId: string; name: string | null; email?: string; role: OrganizationRole; jobTitle: string | null; status: MembershipStatus;
  startsOn: string; endsOn: string | null; endReason: string | null; groups: { id: string; name: string }[]; you: boolean;
}
export interface OrganizationGroup { id: string; name: string; description: string | null; status: "active" | "archive"; members: string[] }
export interface TemplateEntry { label: string; businessRole: string | null; responsibilities: TeamResponsibility[]; proposedRoles: BusinessRole[]; groupId?: string | null }
export interface TemplateVersion { id: string; version: number; entries: TemplateEntry[]; note: string | null; createdAt: string; applications: { id: string; projectId: string; projectName: string | null; appliedAt: string }[] }
export interface OrganizationTemplate { id: string; name: string; description: string | null; status: "active" | "archive"; versions: TemplateVersion[] }
export interface ApplicationLine { index: number; label: string; personId: string | null; outcome: "creer" | "deja-present" | "non-attribue" | "non-eligible"; businessRole: string | null; responsibilities: TeamResponsibility[]; proposedRoles: BusinessRole[]; participationId?: string | null }
export interface DepartureImpact {
  groups: { id: string; name: string }[];
  mandates: { id: string; projectId: string; projectName: string | null; status: MandateStatus; consequence: "termine" | "annule" }[];
  representations: { participationId: string; projectId: string; projectName: string | null; status: string; consequence: "a-revoir" }[];
  projectAccessChanged: false;
}
export interface OrganizationProjectsView {
  projects: {
    projectId: string; name: string | null; owned: boolean; participation: { id: string; status: string; businessRole: string | null } | null;
    mandates: OrganizationMandate[]; representedBy: { membershipId: string; status: string }[];
  }[];
  yourProjects: { projectId: string; name: string; owningOrganizationId: string | null; owningIsThis: boolean }[];
}

const orgPath = (id: string, rest = "") => `/organizations/${encodeURIComponent(id)}${rest}`;
const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

/** Espace d'organisation : 404 sans adhésion, 403 avec motif sinon ; jamais mis en file hors ligne. */
export const organizationsApi = {
  mine: () => request<{ memberships: { organization: Organization; membership: MembershipSelf }[]; mandates: OrganizationMandate[] }>("/organizations"),
  create: (input: { name: string; kind?: string | null; details?: string | null; creationKey: string }) => request<{ organization: Organization; replayed: boolean }>("/organizations", json(input)),
  get: (id: string) => request<OrganizationDetail>(orgPath(id)),
  update: (id: string, input: { name?: string; kind?: string | null; details?: string | null }) => request<{ organization: Organization }>(orgPath(id), send("PATCH", input)),
  setStatus: (id: string, status: OrganizationStatus, confirmName?: string) => request<{ organization: Organization }>(orgPath(id, "/status"), json({ status, ...(confirmName ? { confirmName } : {}) })),
  directory: (id: string) => request<{ members: DirectoryMember[] }>(orgPath(id, "/directory")),
  updateMembership: (id: string, membershipId: string, input: { role?: OrganizationRole; jobTitle?: string | null; status?: "active" | "suspendue" }) =>
    request<{ membership: MembershipSelf }>(orgPath(id, `/memberships/${encodeURIComponent(membershipId)}`), send("PATCH", input)),
  departure: (id: string, membershipId: string) => request<{ membershipId: string; status: MembershipStatus; impact: DepartureImpact }>(orgPath(id, `/memberships/${encodeURIComponent(membershipId)}/departure`)),
  endMembership: (id: string, membershipId: string) => request<{ ended: boolean; impact: DepartureImpact }>(orgPath(id, `/memberships/${encodeURIComponent(membershipId)}/end`), json({})),
  invitations: (id: string) => request<{ invitations: InvitationView[] }>(orgPath(id, "/invitations")),
  invite: (id: string, input: { email: string; role: OrganizationRole; jobTitle?: string | null }, locale: Langue = LANGUE) =>
    request<InvitationCreated>(orgPath(id, "/invitations"), json({ ...input, locale })),
  cancelInvitation: (id: string, invitationId: string) => request<void>(orgPath(id, `/invitations/${encodeURIComponent(invitationId)}`), send("DELETE")),
  groups: (id: string) => request<{ groups: OrganizationGroup[]; projectAccess: "aucun"; message: string }>(orgPath(id, "/groups")),
  createGroup: (id: string, input: { name: string; description?: string | null }) => request<{ group: OrganizationGroup }>(orgPath(id, "/groups"), json(input)),
  updateGroup: (id: string, groupId: string, input: { name?: string; description?: string | null; status?: "active" | "archive" }) => request<{ group: OrganizationGroup }>(orgPath(id, `/groups/${encodeURIComponent(groupId)}`), send("PATCH", input)),
  addToGroup: (id: string, groupId: string, membershipId: string) => request<{ added: boolean; message: string }>(orgPath(id, `/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(membershipId)}`), send("PUT")),
  removeFromGroup: (id: string, groupId: string, membershipId: string) => request<{ removed: boolean; message: string }>(orgPath(id, `/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(membershipId)}`), send("DELETE")),
  templates: (id: string) => request<{ templates: OrganizationTemplate[] }>(orgPath(id, "/templates")),
  createTemplate: (id: string, input: { name: string; description?: string | null; entries: TemplateEntry[]; note?: string | null }) => request<{ template: OrganizationTemplate }>(orgPath(id, "/templates"), json(input)),
  createVersion: (id: string, templateId: string, input: { entries: TemplateEntry[]; note?: string | null }) => request<{ version: TemplateVersion; retroactive: false }>(orgPath(id, `/templates/${encodeURIComponent(templateId)}/versions`), json(input)),
  previewTemplate: (id: string, templateId: string, version: number, input: { projectId: string; assignments: Record<string, string | null> }) =>
    request<{ version: number; plan: ApplicationLine[]; alreadyApplied: string | null; grantsAccess: false }>(orgPath(id, `/templates/${encodeURIComponent(templateId)}/versions/${version}/preview`), json(input)),
  applyTemplate: (id: string, templateId: string, version: number, input: { projectId: string; assignments: Record<string, string | null> }) =>
    request<{ application: { id: string; plan: ApplicationLine[]; appliedAt: string }; replayed: boolean; grantsAccess: false }>(orgPath(id, `/templates/${encodeURIComponent(templateId)}/versions/${version}/apply`), json(input)),
  projects: (id: string) => request<OrganizationProjectsView>(orgPath(id, "/projects")),
  recordParticipation: (id: string, projectId: string) => request<{ participationId: string; created: boolean }>(orgPath(id, `/projects/${encodeURIComponent(projectId)}/participation`), send("PUT", {})),
  declareOwner: (id: string, projectId: string) => request<{ owningOrganizationId: string | null; accessChanged: false }>(orgPath(id, `/projects/${encodeURIComponent(projectId)}/owner`), send("PUT")),
  clearOwner: (id: string, projectId: string) => request<{ owningOrganizationId: string | null; accessChanged: false }>(orgPath(id, `/projects/${encodeURIComponent(projectId)}/owner`), send("DELETE")),
  proposeMandate: (id: string, input: { projectId: string; membershipId: string; responsibilities?: TeamResponsibility[]; replacesMandateId?: string; note?: string | null }) =>
    request<{ mandate: OrganizationMandate; grantsAccess: false }>(orgPath(id, "/mandates"), json(input)),
  cancelMandate: (id: string, mandateId: string) => request<{ status: MandateStatus }>(orgPath(id, `/mandates/${encodeURIComponent(mandateId)}/cancel`), json({})),
  endMandate: (id: string, mandateId: string) => request<{ status: MandateStatus }>(orgPath(id, `/mandates/${encodeURIComponent(mandateId)}/end`), json({})),
  acceptMandate: (mandateId: string) => request<{ status: MandateStatus }>(`/organizations/mandates/${encodeURIComponent(mandateId)}/accept`, json({})),
  declineMandate: (mandateId: string) => request<{ status: MandateStatus }>(`/organizations/mandates/${encodeURIComponent(mandateId)}/decline`, json({})),
  resignMandate: (mandateId: string) => request<{ status: MandateStatus }>(`/organizations/mandates/${encodeURIComponent(mandateId)}/resign`, json({})),
};
/** Langue des courriels déclenchés par l'appel (UM-30) : celle de l'interface, jamais celle du navigateur. */
const withLocale = <T extends object>(body: T, locale: Langue = LANGUE) => ({ ...body, locale });
function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/**
 * Comptes, double authentification, invitations, administration, accès support. Les jetons (liens reçus) ne
 * voyagent que dans le corps POST, jamais dans une adresse. Les mutations d'administration ne sont jamais mises en
 * file hors ligne (aucune clé de mutation persistante).
 */
export const accountApi = {
  login: (email: string, password: string) => request<LoginResult>("/auth/login", json({ email, password })),
  loginMfa: (input: { code: string } | { recoveryCode: string }) => request<CurrentUser>("/auth/login/mfa", json(input)),
  forgotPassword: (email: string, locale: Langue = LANGUE) => request<{ accepted: boolean; message: string }>("/auth/forgot-password", json({ email, locale })),
  resetPassword: (token: string, password: string) => request<{ reset: boolean }>("/auth/reset-password", json(withLocale({ token, password }))),
  confirmEmail: (token: string) => request<{ verified: boolean }>("/auth/verify-email/confirm", json({ token })),
  requestEmailVerification: () => request<{ verified: boolean; mail?: MailOutcome }>("/auth/verify-email/request", json(withLocale({}))),
  cancelDeletion: (token: string) => request<{ cancelled: boolean }>("/auth/cancel-deletion", json({ token })),
  lookupInvitation: (token: string) => request<InvitationLookup>("/auth/invitations/lookup", json({ token })),
  acceptInvitation: (token: string) => request<AcceptedInvitation>("/auth/invitations/accept", json({ token })),
  // Invitations de projet reçues, dans l'application (phase 3) : acceptation ou refus depuis la notification.
  receivedInvitations: () => request<{ invitations: ReceivedInvitation[]; emailVerified: boolean }>("/notifications/invitations"),
  acceptInvitationById: (id: string) => request<AcceptedInvitation>(`/notifications/invitations/${encodeURIComponent(id)}/accept`, json({})),
  declineInvitationById: (id: string) => request<{ declined: boolean }>(`/notifications/invitations/${encodeURIComponent(id)}/decline`, json({})),
  declineInvitation: (token: string) => request<{ declined: boolean }>("/auth/invitations/decline", json({ token })),
  activate: (input: { token: string; password: string; displayName?: string }) =>
    request<{ user: CurrentUser; projectId: string | null; organizationId?: string | null; reviewPackageId?: string | null }>("/auth/activate", json({ ...input, acceptTerms: true })),
  changePassword: (currentPassword: string, newPassword: string) => request<{ changed: boolean; revokedSessions: number }>("/auth/me/password", json(withLocale({ currentPassword, newPassword }))),
  sessions: () => request<{ sessions: AccountSession[] }>("/auth/me/sessions"),
  revokeSession: (id: string) => request<void>(`/auth/me/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
  revokeOtherSessions: () => request<{ revoked: number }>("/auth/me/sessions", { method: "DELETE" }),
  mfaStatus: () => request<MfaStatus>("/auth/me/mfa"),
  mfaSetup: () => request<MfaSetup>("/auth/me/mfa/setup", { method: "POST" }),
  mfaEnable: (password: string, code: string) => request<{ enabled: true; recoveryCodes: string[] }>("/auth/me/mfa/enable", json(withLocale({ password, code }))),
  mfaDisable: (password: string, code: string) => request<{ enabled: false }>("/auth/me/mfa/disable", json(withLocale({ password, code }))),
  mfaRecoveryCodes: (password: string, code: string) => request<{ recoveryCodes: string[] }>("/auth/me/mfa/recovery-codes", json({ password, code })),
  exportUrl: "/auth/me/export",
  deletionEffects: () => request<{ geodataLastAdmin: boolean }>("/auth/me/deletion-effects"),
  deleteAccount: (password: string, geodataLastAdminConfirmed = false) => request<{ deletionAt: string; mail: { queued: boolean; link?: string } }>("/auth/me", { method: "DELETE", body: JSON.stringify(withLocale({ password, confirm: "SUPPRIMER", geodataLastAdminConfirmed })) }),
  // --- Administration (404 pour un non-administrateur, 403 `mfa_required` sans double authentification) ---
  adminUsers: (f: AdminUsersFilters) => request<AdminUsersPage>(`/admin/users${query({ q: f.q, status: f.status, role: f.role, page: f.page, pageSize: f.pageSize, hideTest: f.hideTest ? "true" : "false" })}`),
  adminUser: (id: string) => request<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`),
  adminSetRole: (id: string, role: "user" | "admin") => request<{ user: AdminUser }>(`/admin/users/${encodeURIComponent(id)}/role`, { method: "PATCH", body: JSON.stringify({ role }) }),
  /** OP-6 : option « Auto-contrôle » d'un compte. */
  adminSetSelfControl: (id: string, allowed: boolean) => request<{ user: AdminUser }>(`/admin/users/${encodeURIComponent(id)}/self-control`, { method: "PATCH", body: JSON.stringify({ allowed }) }),
  adminSuspend: (id: string, geodataLastAdminConfirmed = false) => request<{ user: AdminUser }>(`/admin/users/${encodeURIComponent(id)}/suspend`, json(withLocale({ geodataLastAdminConfirmed }))),
  adminReactivate: (id: string) => request<{ user: AdminUser }>(`/admin/users/${encodeURIComponent(id)}/reactivate`, { method: "POST" }),
  adminRevokeSessions: (id: string) => request<{ revoked: number }>(`/admin/users/${encodeURIComponent(id)}/revoke-sessions`, { method: "POST" }),
  adminDelete: (id: string, geodataLastAdminConfirmed = false) => request<{ deletionAt: string; mail?: { queued: boolean; link?: string } }>(`/admin/users/${encodeURIComponent(id)}`, { method: "DELETE", body: JSON.stringify(withLocale({ geodataLastAdminConfirmed })) }),
  adminTrash: () => request<{ graceDays: number; items: AdminTrashItem[] }>("/admin/trash"),
  adminRestore: (id: string) => request<{ user: AdminUser }>(`/admin/users/${encodeURIComponent(id)}/restore`, { method: "POST" }),
  adminAnonymize: (id: string, confirmEmail: string) => request<{ anonymized: true; userId: string }>(`/admin/users/${encodeURIComponent(id)}/anonymize`, json({ confirmEmail })),
  adminInvite: (email: string, locale: Langue = LANGUE) => request<InvitationCreated>("/admin/users/invitations", json({ email, locale })),
  adminInvitations: (status?: InvitationStatus, hideTest = false) => request<{ invitations: InvitationView[] }>(`/admin/invitations${query({ status, hideTest: hideTest ? "true" : "false" })}`),
  adminCancelInvitation: (id: string) => request<void>(`/admin/invitations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  // --- Projet : invitations et accès support (propriétaire) ---
  cancelProjectInvitation: (projectId: string, id: string) => request<void>(`/projects/${projectId}/members/invitations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  supportGrants: (projectId: string) => request<SupportGrantsView>(`/projects/${projectId}/support-grants`),
  grantSupport: (projectId: string, input: { adminId: string; hours: number; purpose: string }) => request<{ grant: SupportGrant }>(`/projects/${projectId}/support-grants`, json(input)),
  revokeSupport: (projectId: string, grantId: string) => request<void>(`/projects/${projectId}/support-grants/${encodeURIComponent(grantId)}`, { method: "DELETE" }),
};

/** Une proposition Harmonie pour une étape — jamais présentée comme acquise. */
export interface HarmonieOption {
  title: string;
  proposal: string;
  benefit: string;
  tradeoff: string;
  validation: string;
}

export type ParcoursStepStatus = "a-faire" | "en-cours" | "termine";

export interface ParcoursStepResult {
  donnee: string | null;
  hypothese: string | null;
  raw: string | null;
}

export type ParcoursFieldType = "text" | "textarea" | "number" | "date";
export interface ParcoursFormField {
  key: string;
  label: string;
  type: ParcoursFieldType;
}
export interface ParcoursStepForm {
  intro: string | null;
  fields: ParcoursFormField[];
}

export type ParcoursFieldValue = string | number | null;

export type HarmonieProposalStatus = "proposed" | "retained" | "adapted" | "translated" | "drawn" | "verified" | "dismissed";

export interface HarmonieProposalDecision {
  status: HarmonieProposalStatus;
  notes: string;
  owner: string;
  proof: string;
  link: string;
  adaptedText: string | null;
  decisionVersion: number;
  updatedAt: string | null;
  history: { at: string; status: HarmonieProposalStatus; text: string | null; proof: string | null; owner: string | null; reason: string | null }[];
  /** Empreinte des données de l'étape quand le choix a été retenu (`acceptedHash`) ; `null` sans choix retenu. */
  acceptedHash?: string | null;
  /** Ce que la proposition disait à l'arbitrage (conserve un choix dont la proposition a disparu). */
  snapshot?: { ref: string; key: string; group: "parti" | "local"; title: string; text: string; source: string; targets: number[]; roomId?: string; objectId?: string } | null;
}

export interface HarmonieStepState {
  revision: number;
  generatedAt: string | null;
  /** Empreinte des données à la dernière génération (« Actualiser les propositions ») ; `null` tant que l'étape n'a pas été générée. */
  generatedHash?: string | null;
  proposals: Record<string, HarmonieProposalDecision>;
}

export interface ParcoursStepContent {
  status: ParcoursStepStatus;
  choice: string | null;
  headline: string | null;
  decision: string | null;
  why: string | null;
  alternatives: string | null;
  owner: string | null;
  proof: string | null;
  result: ParcoursStepResult | null;
  sourceStatus: string | null;
  fields: Record<string, ParcoursFieldValue>;
  harmonie: HarmonieStepState;
}

/** Une proposition Harmonie telle que le serveur la calcule pour ce projet (définition × profil × arbitrages). */
export interface HarmonieProposal {
  id: string;
  ref: string;
  key: string;
  stage: number;
  scope: string;
  group: "parti" | "local";
  title: string;
  text: string;
  originalText: string;
  benefit: string;
  tradeoff: string;
  conditions: string;
  why: string;
  source: string;
  targets: number[];
  recommended: boolean;
  decision: HarmonieProposalDecision;
  retained: boolean;
  stateLabel: string;
  /** « À réexaminer · choix conservé » : choix pris sur d'autres données, ou proposition disparue (`orphaned`). */
  stale: boolean;
  orphaned: boolean;
  /** Étape 01 : zonage calculé sur le contour de la parcelle (`null` sans contour exploitable). */
  zoning?: SiteZoning | null;
  /** Étape 01 : le zonage en WGS84 quand la parcelle est géoréférencée (superposition sur le fond MapTiler, hypothèse). */
  zoningGeographic?: SiteZoningGeographic | null;
  /** Propositions localisées (étapes 10/11) : le local du modèle et l'objet natif. */
  roomId?: string;
  objectId?: string;
}

/** Étape 01 — le bloc « site » servi avec l'étape : parcelle, géolocalisation, observations déclarées, proposition de départ. */
export interface SiteView {
  /** Position du terrain retirée par le serveur : compte sans droit d’export. */
  positionMasquee?: true;
  parcel: {
    parcelNumber: string;
    commune: string;
    crs: string;
    units: string;
    vertexIds: string[];
    vertexCount: number;
    officialArea: number | null;
    sourceFile: string;
    area: number;
    /** Contour dans le repère local (origine au centroïde, mètres). */
    local: Point2[];
  };
  geo: { center: GeographicCoordinate | null; points: GeographicCoordinate[] | null; source: string; hypothesis: boolean };
  frontage: number | null;
  observations: SiteObservations;
  recommendation: { key: "A" | "B" | "C"; reason: string };
}

/** Ce que « Enregistrer ces données » envoie (`save-site` du prototype). */
export type SiteObservationsInput = Pick<SiteObservations, "frontageEdge" | "approachStatus" | "priority" | "frontContext" | "backContext" | "source" | "note"> & {
  geographic?: SiteObservations["geographic"];
};

/** Une pièce jointe d'une étape (« Sources de l'étape »). */
export interface StepFile {
  id: string;
  name: string;
  type: string;
  size: number;
  addedAt: string;
}

export interface IncomingIntention {
  origin: number;
  originLabel: string;
  id: string;
  ref: string;
  title: string;
  text: string;
  status: HarmonieProposalStatus;
  stateLabel: string;
  decisionVersion: number;
  /** « Source à réexaminer » : l'étape d'origine est elle-même périmée. */
  originStale: boolean;
}

export interface HarmonieProfile {
  key: string;
  sourceType: string;
  label: string;
  site: string;
  usage: string;
  decor: string;
}

/** Une des 21 étapes du Parcours : définition générique + contenu propre au projet + vue Harmonie calculée par le serveur. */
export interface ParcoursStep {
  number: number;
  title: string;
  phase: string;
  key: string | null;
  scope: string | null;
  goal: string | null;
  inputs: string | null;
  deliverable: string | null;
  method: string | null;
  topic: string | null;
  harmonieOptions: HarmonieOption[];
  transmitsTo: number[];
  form: ParcoursStepForm | null;
  status: ParcoursStepStatus;
  content: ParcoursStepContent;
  proposals: HarmonieProposal[];
  incoming: IncomingIntention[];
  retainedCount: number;
  /** « Données pertinentes modifiées » : propositions générées sur d'autres données (`isStageStale`). */
  stale: boolean;
  /** Choix retenus mais à réexaminer. */
  staleRetainedCount: number;
  profile: HarmonieProfile;
  /** Étape 01 seulement ; `null` ailleurs. */
  site: SiteView | null;
  /** Étape 10 : proposition de départ calculée sur le modèle ; `null` ailleurs. */
  recommendation: { key: string; reason: string } | null;
  /** Étapes 10/11 : empreinte et niveaux du modèle lu ; `null` sans modèle. */
  model: { nativeHash: string; floors: { id: string; name: string; count: number; rooms: number }[]; roomCount: number } | null;
  /** Étapes ≥ 07 avec cas de programme appliqué : « Programme : N fiches · X m² de cibles de travail ». */
  programme: { spaceCount: number; total: number | null } | null;
}

/** Bilan Harmonie du bâtiment conçu (flow-v62) tel que le serveur le calcule sur le modèle courant. */
export interface DesignReviewView {
  analysis: {
    version: string;
    name: string;
    nativeId: string | null;
    nativeHash: string;
    inputHash: string;
    facts: { parcelArea: number | null; officialArea: number | null; footprint: number | null; setbackArea: number | null; setbacks: number[]; inside: boolean | null; insideSetback: boolean | null; gross: number | null; net: number | null; roomArea: number; roomCount: number; height: number | null };
    floors: { id: string; name: string; elevation: number | null; height: number | null; gross: number | null; slabNet: number | null; rooms: number; count: number; columns: number; stairs: number; voidArea: number | null }[];
    rooms: { id: string; objectId: string; level: string; levelName: string; name: string; area: number; usage: string; capacity: number | null; ratio: number | null; width: number | null; doors: number; windows: number; furniture: number; target: number | null; delta: number | null; reading: string; status: string; sector: string }[];
    entry: { id: string; width: number | null; height: number | null; wallId: string; gridBearing: number; trueBearing: number | null; source: string } | null;
    totals: { programme: number; total: number } | null;
    issues: { id: string; priority: string; title: string; body: string; refs: string[]; step: number }[];
    sourceSummary: string;
    generatedAt: string;
    stale: boolean;
  };
  audit: { id: string; name: string; status: "OK" | "À documenter" | "Écart"; detail: string }[];
  review: { version: string; name: string; at: string; signature: string; modelSignature: string; status: string; automatic: boolean; summary: string; counts: { levels: number; rooms: number; issues: number } } | null;
  history: DesignReviewView["review"][];
  assumptions: { id: string; topic: string; value: string; source: string; validation: string; owner: string; status: string }[];
  georeference: { latitude: number; longitude: number; projectNorth: number | null; source: string; hypothesis: boolean } | null;
  /** Observation déclarée du contexte extérieur (`site-note` du prototype), null tant que rien n'est déclaré. */
  siteContext: { observation: string; observationStatus: string; observedAt: string; satelliteObserved: boolean; elevation?: { value: number; unit: "m"; coordinates: [number, number]; at: string; source: string; quality: string } | null } | null;
  profileLabel: string;
  example: boolean;
  compass: { values: Record<string, unknown>; status: { ready: boolean; missing: string[]; facing: number | null; sitting: number | null; gua: { n: number; name: string; element: string; group: string; direction: string } | null } };
  natal: { ready: boolean; missing: string[]; base: Record<string, number> | null };
  /** Plans de lecture SVG par niveau (composés par le serveur depuis les polygones réels). */
  plans: Record<string, string>;
  /** Fragments HTML du bilan (mêmes fonctions que le rapport téléchargé). */
  html: { synthesis: string; metrics: string; levelTable: string; rooms: Record<string, string>; exampleRooms: string | null; issues: string; audit: string; assumptions: string; sources: string; designTrace: string };
  /** « Derniers événements » de l'onglet Transmission : les 10 derniers du journal daté (modèle, programme, parcelle, revue, MapTiler). */
  events: { at: string; kind: string; label: string; detail: string }[];
  /** « Textes manuels préservés » : les champs conservés face aux textes proposés par le programme (« Adopter cette proposition »). */
  conflicts: ProgrammeFieldConflict[];
  css: string;
}

export interface CompassInput {
  facing?: number | string | null;
  source?: string;
  facadeReason?: string;
  date?: string;
  uncertainty?: number | string | null;
  declination?: number | string | null;
  declinationSource?: string;
  basis?: "" | "magnetic" | "geographic" | "grid";
  confirmed?: boolean;
}

/** Résultat de « Importer projet JSON » : les projets créés (une base V5 peut en contenir plusieurs) et leurs réserves. */
export interface ImportedProjects {
  projects: { id: string; code: string; name: string; origin: "fadi" | "parcours-v7" | "parcours-v6" | "parcours-v5"; warnings: string[] }[];
}

export interface HarmonieDecisionInput {
  status: HarmonieProposalStatus;
  notes?: string;
  owner?: string;
  proof?: string;
  link?: string;
}

export type ProgrammeMode = "min" | "cible" | "max";

export interface ProgrammeRepartition {
  type: string;
  /** `null` : non évalué (champ vidé), jamais zéro. */
  baseArea: number | null;
  mode: ProgrammeMode;
  custom: Record<string, number | null>;
  components: string[];
  stored: boolean;
}

export interface ProgrammeView {
  repartition: ProgrammeRepartition;
  typeLabel: string;
  rows: { key: string; label: string; range: [number, number]; ratio: number | null; area: number | null }[];
  totals: ProgrammeTotals;
  reference: {
    subtitle: string;
    modes: { key: ProgrammeMode; label: string }[];
    types: { key: string; label: string }[];
    adjacency: [string, string][];
    statusNote: string;
    transfer: { title: string; rules: string; control: string };
  };
  programmeCase: ProgrammeCaseView | null;
  resolvedExample: boolean;
}

export type ProgrammeSumsView = Record<"principal" | "circulation" | "technique" | "sanitaires" | "convivialite" | "supportAutres" | "parois" | "support" | "programme" | "total", number | null>;

/** Le cas de programme appliqué au projet, tel que le module Programmation le sert ; `readOnly` pour le cas d'un exemple conservé en pièce jointe. */
export type ProgrammeCaseView = {
  title: string | null;
  scenarioLabel: string | null;
  revision: number | null;
  users: string | null;
  spaceCount: number;
  sums: ProgrammeSumsView;
  readOnly?: boolean;
} & Partial<
  Omit<ProgrammeCase, "title" | "scenarioLabel" | "revision" | "users"> & {
    profileLabel: string;
    libraryCaseExists: boolean;
    conflicts: ProgrammeFieldConflict[];
    decisionReview: { required: boolean; reason: string; at: string } | null;
    decisionHistoryCount: number;
    history: { revision: number; title: string; scenarioLabel: string; updated: string; archived: string }[];
  }
>;

/** « Programme ↔ modèle dessiné » (`modelView`) : lignes du programme appliqué, zones liées et disponibles. */
export interface ProgrammeModelLinksView {
  applied: boolean;
  revision: number | null;
  title?: string;
  scenarioLabel?: string;
  rows: ProgrammeModelLinkRow[];
  roomCount: number;
  hasModel: boolean;
}

/** Registre des hypothèses (`hypothesisView`) après modification. */
export interface ProgrammeHypothesesView {
  hypotheses: (BuildingHypothesis & { updated?: string })[];
  revision: number;
}

export type SurfaceTransferView = SurfaceTransfer;

/** Module Analyses métier : tout est calculé à la lecture et tagué de la révision du modèle et des empreintes. */
export interface AnalysesView {
  version: string;
  computedAt: string;
  modelRevision: number;
  nativeHash: string;
  inputHash: string;
  profileLabel: string;
  example: boolean;
  quantities: DerivedQuantities;
  checks: TraceableCheck[];
  totals: Record<CheckStatus, number>;
  results: StepResults;
  structure: { statements: StructureStatement[]; source: string } | null;
  circulation: { revision: number | null; spaces: { code: string; name: string; levels: string[]; area: number; dimension: string; use: string }[]; totals: Record<string, number>; note: string; source: string } | null;
  scenarios: ProgrammeScenarioRow[];
}

/** Module Documents : un document productible, sa dernière production et son actualité. */
export interface DocumentDescriptor {
  kind: string;
  group: "harmonie" | "bilan" | "atelier" | "dessins" | "tableaux" | "exemple" | "archive";
  label: string;
  fileName: string;
  href: string;
  stepNumber: number | null;
  current: { modelRevision: number; inputHash: string };
  produced: { producedAt: string; modelRevision: number; inputHash: string; count: number } | null;
  freshness: "a-jour" | "perime" | null;
}

export interface DrawingExportRecord {
  id: string;
  kind: string;
  fileName: string;
  size: number;
  levelId: string | null;
  levelName: string | null;
  modelRevision: number;
  nativeHash: string;
  createdAt: string;
}

export interface DocumentsView {
  modelRevision: number;
  nativeHash: string;
  computedAt: string;
  documents: DocumentDescriptor[];
  /** Paquets Studio diffusés ou retirés (lecture seule, produits par le flux de publication). */
  studioPackages?: StudioPackageDocument[];
  /** Dossiers de conception Studio (E.3-03, E.3-06), recalculés depuis des révisions immuables. */
  studioDossiers?: StudioDossierDocument[];
  /** Code d'erreur du groupe des dossiers Studio quand il n'a pas pu être lu (les autres groupes restent servis). */
  studioDossiersError?: string | null;
}

/** Dossier de conception Studio tel que le module Documents le liste (`lib/documents.ts` côté API). */
export interface StudioDossierDocument {
  kind: string;
  group: "studio-dossier";
  dossierId: string;
  title: string;
  studyId: string;
  studyName: string;
  sheetCount: number;
  hash: string | null;
  /** Code d'erreur (jamais un texte du serveur) : libellé traduit par `libelleErreurDossier`. */
  error: string | null;
  sources: { variantId: string; variantName: string | null; revisionId: string; revisionShort: string }[];
  updatedAt: string;
  files: { format: "pdf" | "json"; href: string }[];
}

/** Paquet figé d'une publication Studio, tel que le module Documents le liste (`lib/documents.ts` côté API). */
export interface StudioPackageDocument {
  kind: string;
  group: "studio";
  publicationId: string;
  title: string;
  studyId: string;
  studyName: string;
  variantId: string;
  variantName: string;
  revisionId: string;
  revisionShort: string;
  status: "diffuse" | "retire";
  /** Contenu (E.3-07) : dossier complet, ou dessin 2D indépendant (sans IFC), ou dossier de conception (lot PUB) ; absent : complet (serveur antérieur). */
  contenu?: "complet" | "dessin-2d" | "dossier-conception";
  diffusedAt: string | null;
  diffusedBy: string | null;
  withdrawnAt: string | null;
  documentHash: string;
  packageHash: string;
  freshness: "a-jour" | "perimee";
  replacedBy: string | null;
  files: { format: string; fileName: string; mime: string; size: number; sha256: string; href: string }[];
}

/** Module Collaboration. */
export interface ProjectComment {
  id: string;
  stepNumber: number | null;
  /** Réponse en fil : le commentaire d'origine ; null au premier niveau. */
  parentId: string | null;
  /** Entrée du journal de l'Atelier commentée (révision résultante), null sinon (D-055). */
  atelierRevision?: number | null;
  authorEmail: string;
  body: string;
  /** Audience (écart E1) : `equipe` = propriétaire et éditeurs ; `projet` = tous les membres, lecteurs compris. */
  audience: CommentAudience;
  createdAt: string;
  mine: boolean;
}

/** Audience d'un commentaire ou d'une observation à l'intérieur du projet, décidée et filtrée par le serveur. */
export type CommentAudience = "equipe" | "projet";

export interface RevisionEvent {
  at: string;
  kind: string;
  label: string;
  detail: string;
  stepNumber: number | null;
  revision: number | null;
}

export interface HistoryProject {
  id: string;
  code: string;
  name: string;
}

export interface HistoryEvent extends RevisionEvent {
  id: string;
  project: HistoryProject;
  authorId: string | null;
  authorLabel: string | null;
  source: "snapshot" | "record" | "ledger";
}

export interface HistoryView {
  scope: "project" | "platform";
  project: HistoryProject | null;
  events: HistoryEvent[];
  readAt: string;
  coverage: {
    limit: number;
    truncated: boolean;
    omittedInvalidDates: number;
    sources: string[];
    notice: string;
  };
}

export interface CollaborationView {
  access: { ownerEmail: string; you: string; role: ProjectRole; canExport: boolean; members: ProjectMember[]; lock: EditingLock | null; sharing: { available: boolean; reason: string } };
  sync: { modelRevision: number; journalEntries: number; lastModelWrite: string | null; offline: { available: boolean; reason: string } };
  journal: RevisionEvent[];
  comments: ProjectComment[];
}

/** Bibliothèque des bâtiments : index et fiche d'un cas. */
export interface BuildingLibraryIndex {
  version: string;
  date: string;
  surfaceConvention: string;
  profiles: { id: string; label: string; tags: string }[];
  /** Les 21 étapes et ce que chacune reçoit du cas (`routeNames` du prototype). */
  steps: { number: number; title: string; route: string }[];
  cases: {
    id: string;
    type: string;
    subtype: string;
    title: string;
    capacity: number | null;
    unit: string;
    users: string;
    summary: string;
    origin: string;
    sourceKey: string | null;
    spaceCount: number;
    scenarioCount: number;
    programmeArea: number;
    paroisArea: number;
  }[];
}

export interface BuildingCaseDetail {
  case: BuildingCase;
  references: BuildingReference[];
  surfaceConvention: string;
  version: string;
}

export interface ApplyProgrammeCaseInput {
  caseId: string;
  scenarioId: string;
  jurisdiction: "Maroc" | "France" | "Suisse" | "Autre / à préciser";
  replaceText: boolean;
}

export interface ParcoursExample {
  id: string;
  kind: "exemple-complet" | "archive";
  name: string;
  summary: string;
  stepsWithContent: number;
  documentedDecisions: number;
}


export interface ParcelFileMeta {
  id: string;
  number: number;
  parcelNumber: string;
  sourceFilename: string;
  name: string;
  crs: string;
  revision: number;
  updated_at: string;
  area: number | null;
  perimeter: number | null;
  boundaryCount: number;
}

export interface ParcelSummary {
  name: string;
  crs: string;
  parcelNumber: string;
  area: number | null;
  perimeter: number | null;
  boundaryCount: number;
}

export interface ParcelTransmission {
  status: "linked" | "incomplete" | "invalid" | "conflict" | "design-conflict" | "setback-pending";
  reason: string;
  at: string;
  signature: string | null;
  nativeId: string | null;
  parcelId?: string;
  /** La parcelle telle qu'elle a été transmise (mesures dans le plan du CRS). */
  parcel?: ParcelSummary;
}

/** Ensembles d'affichage personnels (classes et calques masqués pour soi, étage associé) et version serveur. */
export interface EnsemblesPersonnels {
  ensembles: { nom: string; niveauId: string | null; classesMasquees: string[]; calquesMasques: string[] }[];
  version: string | null;
}

export interface StudioContext {
  study: { id: string; name: string; projectId: string };
  variant: { id: string; name: string; studyId: string; headRevisionId: string };
  revision: { id: string; parentRevisionId: string | null; document: StudioDocument };
  canWrite: boolean;
  /** Lecture d'une variante : étude ou variante archivée (alors `canWrite` faux). */
  archived?: boolean;
  /** Variante dérivée : variante et révision sources (création et lecture), null sinon. */
  derivedFrom?: StudioProvenance | null;
}
/** Provenance d'une variante dérivée (même étude). */
/** `mode: "copie"` : copie indépendante ; `identites` (nouvel identifiant → source) avec le contexte d'une variante seulement. */
export interface StudioProvenance { variantId: string; revisionId: string; mode?: "copie"; identites?: Record<string, string> }
/** Étude de Studio telle que la liste du projet la renvoie. */
export interface StudioStudySummary { id: string; name: string; initialVariantId: string; createdAt: string; updatedAt: string | null; archived: boolean; workflowPhase?: StudioPhaseWorkflow | null }
/** État de l'étude exemple d'un projet issu de l'exemple P.118 (marquage enregistré par le serveur). */
export interface StudioExempleEtat { etat: "absente" | "partielle" | "complete"; studyId: string | null }
/** Rapport de conversion de l'étude exemple : par niveau, éléments déclarés absents et refusés (données, non traduites). */
export interface StudioExempleRapport {
  version: number;
  empreinte: string;
  niveaux: {
    niveauId: string;
    nom: string;
    variantId: string | null;
    rapport: {
      absents: AbsentConversion[];
      refus: { famille: string; id: string; raison: string; code?: CodeRefusPoteauP118 | CodeRefusDalleP118; sourceId?: string; repere?: string }[];
      poteaux?: RapportPoteauxP118;
      /** Conversion 7 : espaces déclarés repris en données de source. */
      locaux?: RapportLocauxP118;
      /** Conversion 4 (LOD-S2) : dalles reprises, vides, aires en plan dérivées. */
      dalles?: RapportDallesP118;
      /** Conversion 6 : baies du projet retenu, motifs écrits, croisements signalés, éléments non représentés. */
      facade?: RapportFacadeP118;
    };
  }[];
}
/** Variante d'une étude : sa tête de révision est tenue par le serveur. */
export interface StudioVariantSummary { id: string; name: string; headRevisionId: string; archived: boolean; derivedFrom: StudioProvenance | null }
/** Étude ouverte : ses variantes et le droit d'écriture relu par le serveur (qui reste seul juge). */
export interface StudioStudyDetail {
  /** `workflowPhase` : phase déclarée du workflow de conception (REF-01 §06) ; `null` ou absente = non déclarée. */
  study: { id: string; name: string; projectId: string; initialVariantId: string; createdAt: string; updatedAt: string | null; archived: boolean; workflowPhase?: StudioPhaseWorkflow | null };
  variants: StudioVariantSummary[];
  /** Écriture dans l'étude : droit de modification et étude active. */
  canWrite: boolean;
  /** Droit de modification seul (désarchiver une étude archivée). */
  canManage: boolean;
}
/** Source d'une dérivation : variante de l'étude et révision (tête si absente). */
/** Dérivation : `mode` `version` (défaut, identifiants conservés) ou `copie` (copie indépendante, nouvelles identités). */
export interface StudioDerivation { fromVariantId: string; fromRevisionId?: string; mode?: "version" | "copie" }
/** Entête d'une révision (historique append-only, de la plus récente à la plus ancienne). */
export interface StudioRevisionSummary { id: string; parentRevisionId: string | null; source: string; authorId: string; createdAt: string }
/** Comparaison de deux révisions d'une étude : côtés résolus (tête explicite) et différence pure du modèle. */
export interface StudioComparison {
  from: { variantId: string; revisionId: string };
  to: { variantId: string; revisionId: string };
  difference: StudioDifferenceDocuments;
}
/** Fusion de variantes (lot W3-D, X.1-06) : aperçu à trois voies (`studio-fusion/1`), sans le document fusionné. */
export type StudioCoteFusion = "source" | "cible";
export interface StudioConflitFusion {
  id: string;
  type: "modification-concurrente" | "suppression-modification" | "collision-identifiant" | "combinaison-invalide" | "reference-cassee";
  cles: string[];
  propriete: string | null;
  supprimeDans?: StudioCoteFusion;
  reference?: { de: string; vers: string; nature: string };
  etats: { base: string | null; source: string | null; cible: string | null };
  valeurs?: { base: unknown; source: unknown; cible: unknown };
  resolution: StudioCoteFusion | null;
}
export interface StudioApercuFusion {
  schema: "studio-fusion/1";
  changementsSource: { cle: string; etat: "ajoute" | "supprime" | "modifie" }[];
  changementsCible: { cle: string; etat: "ajoute" | "supprime" | "modifie" }[];
  appliques: { cle: string; etat: "ajoute" | "supprime" | "modifie"; origine: "source" | "mixte" | "resolution" }[];
  conflits: StudioConflitFusion[];
  nonResolus: string[];
  resolutionsInconnues: string[];
  provisoire: boolean;
  valide: boolean;
  erreur: { path: string; message: string } | null;
  empreinte: string | null;
  aFusionner: boolean;
}
export interface StudioFusionLue {
  cible: { variantId: string; revisionId: string };
  source: { variantId: string; revisionId: string };
  ancetre: { variantId: string; revisionId: string };
  canWrite: boolean;
  apercu: StudioApercuFusion;
}
export interface StudioFusionCorps { requestId: string; sourceVariantId: string; sourceRevisionId: string; baseRevisionId: string; empreinte: string; resolutions?: Record<string, StudioCoteFusion> }
export type StudioFusionEcrite = StudioContext & { replayed: boolean; fusion: { type: "fusion" | "annulation" } & Record<string, unknown> };
const studioRoot = (p: string) => `/projects/${encodeURIComponent(p)}/studio/studies`;
const studioStudyPath = (p: string, s: string) => `${studioRoot(p)}/${encodeURIComponent(s)}`;
const studioVariantPath = (p: string, s: string, v: string) => `${studioStudyPath(p, s)}/variants/${encodeURIComponent(v)}`;
const studioArchives = (archives?: boolean) => (archives ? "?archives=1" : "");
/**
 * Adresse d'export d'une variante (pièce jointe SVG, DXF ou IFC produite par le serveur, même origine : le cookie de session
 * suit le lien). Sans `revisionId`, le serveur exporte la tête ; avec, la révision historique affichée.
 */
export function studioExportUrl(p: string, s: string, v: string, format: "svg" | "dxf" | "ifc" | "obj" | "stl" | "step" | "gltf" | "blender", revisionId?: string | null): string {
  return `${studioVariantPath(p, s, v)}/export?format=${format}${revisionId ? `&revision=${encodeURIComponent(revisionId)}` : ""}`;
}
/** Commentaire d'une variante (règles de la Collaboration : tout membre commente, l'auteur seul supprime). */
export interface StudioComment {
  id: string;
  variantId: string;
  parentId: string | null;
  /** Révision d'ancrage (citée, ou tête contre laquelle les objets ont été vérifiés), null sinon. */
  revisionId: string | null;
  objectIds: string[];
  authorId: string;
  authorEmail: string;
  /** null : supprimé par son auteur (le fil reste lisible). */
  body: string | null;
  createdAt: string;
  deletedAt: string | null;
  mine: boolean;
  /** Audience du fil (écart E1), absente d'un serveur plus ancien (= tout le projet). */
  audience?: CommentAudience;
  /** Observation issue de ce commentaire (même identifiant), null sinon (absent d'un serveur plus ancien). */
  observation?: StudioObservation | null;
}
export interface StudioCommentInput { body: string; revisionId?: string; objectIds?: string[]; parentId?: string; requestId?: string; audience?: CommentAudience }
/** Observation Studio (E.2) : statut, responsable, échéance et journal, relus du serveur qui fait autorité. */
export type StudioObservationStatut = "ouverte" | "corrigee" | "recontrolee" | "cloturee" | "rouverte";
export type StudioObservationTransition = "corriger" | "recontroler" | "cloturer" | "rouvrir" | "reattribuer";
export interface StudioObservationEvent {
  seq: number;
  action: "ouvrir" | StudioObservationTransition;
  fromStatut: StudioObservationStatut | null;
  toStatut: StudioObservationStatut;
  actorId: string;
  actorEmail: string;
  revisionId: string | null;
  /** Responsable désigné par ce passage (ouverture, réattribution), null sinon. */
  responsableId?: string | null;
  note: string | null;
  at: string;
}
export interface StudioObservation {
  id: string;
  authorId: string;
  responsableId: string;
  responsableEmail: string;
  echeance: string | null;
  statut: StudioObservationStatut;
  correctionRevisionId: string | null;
  recontroleRevisionId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  journal: StudioObservationEvent[];
  /** L'utilisateur courant est le responsable. */
  assignedToMe: boolean;
  /** Passages permis maintenant à l'utilisateur courant (rôle, statut, archive). */
  possibles: StudioObservationTransition[];
}
/** Propriétaire et membres du projet ; `assignable` = peut être responsable d'une observation. */
export interface StudioParticipant { id: string; email: string; role: ProjectRole; assignable: boolean }
export interface StudioCommentsView { comments: StudioComment[]; participants?: StudioParticipant[]; archived?: boolean; me?: { id: string; role: ProjectRole } }
export interface StudioObservationInput { responsableId: string; echeance?: string | null; note?: string; requestId?: string }
export interface StudioObservationTransitionInput { action: StudioObservationTransition; revisionId?: string; responsableId?: string; note?: string; requestId?: string }
/** Étapes du Parcours rattachées à une étude Studio (`available` : étapes du projet, libellés des définitions). */
export interface StudioStudySteps {
  steps: { number: number; createdAt: string }[];
  available: { number: number; title: string; phase: string }[];
  canWrite: boolean;
}
/** Site de l'étude : référence de site GeoData reprise d'une étude d'analyse du projet (copie figée, serveur seul juge). */
export interface StudioEtudeSite {
  revision: number;
  site: {
    /** Vides (null) sans le droit d'export : le serveur ne montre pas la position. */
    referenceGeoData: unknown; empreinteGeoData: string | null; origine: { etudeId: string; revision: number };
    reprisLe: string; reprisPar: string | null; reprisParNom: string | null;
  } | null;
  canWrite: boolean;
  choices: { id: string; nom: string | null; revision: number }[];
}
/** Publication Studio d'une révision de variante (statuts, approbation liée, paquet figé ; le serveur fait autorité). */
export type StudioPublicationStatus = "travail" | "soumis" | "approuve" | "refuse" | "diffuse" | "retire";
export type StudioPublicationTransition = "soumettre" | "approuver" | "refuser" | "diffuser" | "retirer" | "actualiser";
/** Dimensions distinctes (lot E.4) : travail, diffusion ; l'actualité est `freshness`. */
export type StudioPublicationWorkStatus = "brouillon" | "en-revue" | "approuve" | "refuse";
export type StudioPublicationDiffusionStatus = "non-diffuse" | "diffuse" | "retire" | "remplace";
export interface StudioPackageFile { format: "svg" | "dxf" | "ifc" | "pdf" | "json"; fileName: string; mime: string; size: number; sha256: string }
/** Manifeste figé multi-sources d'un dossier : sources coordonnées, métadonnées gelées, empreintes des documents. */
export interface StudioPublicationManifest {
  schema: "studio-publication-manifest/1";
  sources: { role: "principale" | "coordonnee"; variantId: string; revisionId: string; documentHash: string }[];
  meta: { projectCode: string; projectName: string; studyName: string; variantName: string; revisionCreatedAt: string };
  documents: { format: string; fileName: string; mime: string; size: number; sha256: string }[];
  /** Lot PUB (IF-009) : intention / usage déclaré. */
  usage?: string;
  /** IF-009 : règles, rapports de contrôle, observations bloquantes et leur résolution. */
  controles?: {
    regles: { type: "exigences" | "metre"; id: string; version: string }[];
    rapports: { controleId: string; variantId: string; revisionId: string; version: number | null; execution: string; conclusion: string | null; documentHash: string }[];
    observations: { issueId: string; observationId: string; variantId: string; gravite: "bloquante"; statut: string; resolution: "resolue" | "derogee" | "ouverte" }[];
  };
  /** EX-074 / EX-076 : dossier de conception publié et ses pièces. */
  dossier?: {
    id: string; titre: string; empreinte: string;
    pieces: { ordre: number; documentId: string; nature: "feuille" | "vue-coupe"; origine: "dessin-2d" | "derive-maquette"; presentation: "document-independant" | "extrait-synchronise"; sources: { variantId: string; revisionId: string; documentHash: string }[]; empreinte: string }[];
  };
}
export type StudioManifestDrift =
  | { type: "source"; role: "principale" | "coordonnee"; variantId: string; revisionFigee: string; revisionCourante: string | null }
  | { type: "meta"; champ: string; figee: string; courante: string }
  | { type: "documents"; formats: string[] }
  | { type: "controles" };
export interface StudioPublicationEvent {
  id: string; action: "creer" | "remplacer" | StudioPublicationTransition; fromStatus: StudioPublicationStatus | null; toStatus: StudioPublicationStatus;
  workStatus?: StudioPublicationWorkStatus | null; diffusionStatus?: StudioPublicationDiffusionStatus | null; manifestHash?: string | null; relatedPublicationId?: string | null;
  author: { id: string; email: string }; comment: string | null; revisionId: string; documentHash: string; headRevisionId: string; createdAt: string;
  /** Délégation employée par cette décision (EX-085) ; absente ou null : droit propre de l'auteur. */
  delegationId?: string | null;
  /** OP-6 : approbation marquée auto-contrôle ; null hors approbation et avant le lot. */
  selfControl?: boolean | null;
  /** Base d'autorité de la transition (écart E5, CR-D6) ; null pour une entrée antérieure. */
  authority?: StudioPublicationAuthority | null;
}
/** Au titre de quoi une transition de publication a été permise (écart E5). */
export type StudioPublicationAuthority =
  | { base: "role-projet"; role: "proprietaire" | "editeur" }
  | { base: "role-metier"; role: "approbateur" | "diffuseur"; portee: "projet" | "etroite" }
  | { base: "delegation"; delegationId: string }
  | { base: "revue-externe" };
export interface StudioPublication {
  id: string; projectId: string; studyId: string; variantId: string; variantName: string; title: string;
  revisionId: string; documentHash: string; status: StudioPublicationStatus;
  /** Contenu (E.3-07) : complet, ou dessin 2D indépendant (SVG, DXF, feuille PDF ; sans IFC), ou dossier de conception (lot PUB). */
  contenu?: "complet" | "dessin-2d" | "dossier-conception";
  workStatus: StudioPublicationWorkStatus; diffusionStatus: StudioPublicationDiffusionStatus;
  manifest: StudioPublicationManifest | null; manifestHash: string | null; manifestBuiltAt: string | null;
  createdBy: { id: string; email: string }; createdAt: string; updatedAt: string;
  approval: { revisionId: string; documentHash: string; manifestHash?: string | null; by: { id: string; email: string } | null; at: string | null; delegationId?: string | null } | null;
  /** OP-6 : approbation marquée auto-contrôle (true), non (false), ou null (avant le lot, ou non approuvée). */
  approvedSelfControl?: boolean | null;
  diffusion: { by: { id: string; email: string } | null; at: string | null; packageHash: string; manifestHash?: string | null; files: StudioPackageFile[] } | null;
  headRevisionId: string; freshness: "a-jour" | "perimee"; drift: StudioManifestDrift[]; replacedBy: string | null;
  /** Documents régénérés comparés, ou non vérifiés (liste sans régénération en cache) ; l'actualité ne vaut alors que pour les sources et les noms. */
  documentsCheck?: "verifiee" | "non-verifiee";
  replacement: { publicationId: string; by: { id: string; email: string } | null; at: string | null } | null;
  withdrawal: { by: { id: string; email: string }; at: string; comment: string | null } | null;
  allowed: StudioPublicationTransition[];
  /** Délégation que le compte, sans droit propre, peut employer pour approuver ou refuser (EX-085) ; le serveur revérifie. */
  delegation?: { id: string; delegator: { id: string; email: string }; endsAt: string; reason: string } | null;
  events?: StudioPublicationEvent[];
}
export interface StudioPublicationTransitionInput { comment?: string; manifestHash?: string; revisionId?: string; documentHash?: string; delegationId?: string }
/** Délégation d'approbation (EX-085) : portée, période (début inclus, fin exclue), délégant, délégué, motif, journal. */
export type StudioDelegationScopeType = "projet" | "etude" | "variante" | "publication";
export interface StudioDelegation {
  id: string; projectId: string; delegator: { id: string; email: string }; delegate: { id: string; email: string };
  scope: { type: StudioDelegationScopeType; id: string | null }; startsAt: string; endsAt: string; reason: string; createdAt: string;
  state: "a-venir" | "active" | "expiree" | "revoquee";
  revocation: { by: { id: string; email: string }; at: string; reason: string } | null;
  canRevoke: boolean;
  events: { id: string; action: "creer" | "revoquer" | "employer"; actor: { id: string; email: string }; publicationId: string | null; publicationAction: "approuver" | "refuser" | null; comment: string | null; createdAt: string }[];
}
export interface StudioDelegationInput { delegateId: string; scopeType: StudioDelegationScopeType; scopeId?: string; startsAt: string; endsAt: string; reason: string; requestId?: string }
/** OP-6 : autre approbateur nommé (sans e-mail dans l'espace de revue externe). */
export interface ApprobateurPossible { name: string | null; role: "proprietaire" | "approbateur" | "approbateur-revue" }
/** OP-6 : aperçu de l'auto-contrôle (Studio et revue externe) ; `approvers` renseigné quand l'approbation serait refusée. */
export interface ControleApprobation { autoControle: boolean; revisionsAuteur: number; soumisParLui: boolean; autorise: boolean; approvers: ApprobateurPossible[] }
const studioPublicationPath = (p: string, s: string, id: string) => `${studioStudyPath(p, s)}/publications/${encodeURIComponent(id)}`;
/** Fichier figé d'un paquet diffusé (téléchargement direct). */
export function studioPackageFileUrl(p: string, s: string, id: string, format: StudioPackageFile["format"]): string {
  return `${studioPublicationPath(p, s, id)}/files/${format}`;
}
/** Saisie d'une feuille composée (E.3-02) : numéro, titre, mise en page, calques de la vue source, auteur du cartouche. */
export interface StudioSheetInput {
  number: string; title: string; format: "A4" | "A3" | "A2" | "A1"; orientation: "portrait" | "paysage"; scale: number | "ajuster";
  layers?: string[] | null; author?: string | null;
}
/** Feuille composée telle que le serveur la rend : révision épinglée, actualité, provenance recalculée. */
export interface StudioSheet {
  id: string; studyId: string; variantId: string; variantName: string;
  revisionId: string; headRevisionId: string; freshness: "a-jour" | "perimee";
  definition: StudioFeuilleComposeeDefinition;
  provenance: null | { documentHash: string; vue: StudioVueDocumentaire; empreinte: string; echelle: string; decoupee: boolean; cartouche: Required<StudioSheetTitleBlock> };
  error: string | null;
  createdBy: { id: string; email: string }; createdAt: string; updatedAt: string;
  files: { svg: string; pdf: string };
}
/** Vue de coupe enregistrée (EX-075, lot PUB), recalculée par le serveur depuis sa révision épinglée. */
export interface StudioVueCoupeDefinitionSaisie {
  nom: string; niveau: { repere: "local-3d"; z: number }; cadrage: { xMin: number; yMin: number; xMax: number; yMax: number }; echelle: number;
  visibilite?: { calques: string[] }; styles: { trait: "fin" | "moyen" | "fort"; hachure: "aucune" | "diagonale" | "croisee" };
  annotations: { id: string; type: "texte" | "repere"; position: { x: number; y: number }; texte: string }[];
}
export interface StudioSectionView {
  id: string; studyId: string; variantId: string; revisionId: string; headRevisionId: string; freshness: "a-jour" | "perimee";
  definition: StudioVueCoupeDefinitionSaisie;
  vue: { schema: "studio-vue-coupe/1"; empreinteSection: string; empreinte: string; horsCadrage: number; coupe: { segments: unknown[]; sources: { id: string; segments: number }[]; exactsNonCoupes?: string[] } } | null;
  error: string | null; createdBy: string; createdAt: string; updatedAt: string;
}
export interface StudioDossierInput {
  title: string; sheetIds: string[]; quantities?: { variantId: string; revisionId?: string } | null; includeFidelity?: boolean;
  /** EX-076 (lot PUB) : vues de coupe de la maquette réunies au dossier. */
  sectionViewIds?: string[];
  /** Modification seulement : réépingle le métré sur la révision envoyée et reprend les ajustements enregistrés depuis. */
  repinQuantities?: boolean;
}
export interface StudioDossier {
  id: string; studyId: string; title: string; sheetIds: string[];
  quantities: { variantId: string; revisionId: string } | null; includeFidelity: boolean;
  /** Borne du journal des ajustements lue par le métré (séquence max à l'épinglage) ; null : aucun ajustement pris en compte. */
  quantitiesAdjustmentSeq: number | null;
  /** EX-076 (lot PUB) : vues de coupe jointes ; absent d'un serveur antérieur. */
  sectionViewIds?: string[];
  createdBy: { id: string; email: string }; createdAt: string; updatedAt: string;
  files: { pdf: string; json: string };
}
/** Préférences d'outils Studio du compte : visibilité dans les barres seulement, jamais un droit (B.2-06). */
export interface StudioGroupeOutilsVue { id: string; nom: string; outils: string[] }
export interface StudioToolPreferencesInput {
  profil: string; favoris: string[]; personnel: string[]; groupes?: StudioGroupeOutilsVue[];
  /** Raccourcis personnels (EX-034) : capacité → combinaison ; absent : inchangés. */
  raccourcis?: Record<string, string>;
  /** Ordre des capacités (EX-034) ; absent : inchangé. */
  ordre?: string[];
}
export interface StudioToolPreferences extends StudioToolPreferencesInput {
  groupes: StudioGroupeOutilsVue[];
  /** Profil persistant (EX-034) : identifiant stable (null tant que rien n'est enregistré), propriétaire, version, provenance. */
  profileId?: string | null;
  proprietaire?: string | null;
  version?: number;
  importeDe?: string | null;
  /** Outils enregistrés puis retirés du registre (écartés à la lecture). */
  retires: string[];
  /** Version du manifeste du catalogue d'outils du serveur. */
  manifeste: string;
  updatedAt: string | null;
}
/** Catalogue autorisé : droit réel d'exécution de chaque outil pour le compte dans ce projet (B.2-06). */
/** Fichier de profil d'outils échangé (EX-034, format `fadi-studio-profil/1`). */
export interface StudioProfilExporte {
  format: "fadi-studio-profil/1"; profileId: string; proprietaire?: string; version: number; manifeste?: string;
  profil: string; favoris: string[]; personnel: string[]; groupes: StudioGroupeOutilsVue[]; ordre: string[]; raccourcis: Record<string, string>;
}
/** Conflit de raccourci détecté à l'import (EX-034). */
export interface StudioConflitRaccourci { raccourci: string; capacite: string; type: "doublon" | "registre" | "editeur" | "navigateur"; avec: string }
export interface StudioCatalogueAutorise {
  manifeste: string;
  role: string;
  droits: { lecture: true; ecriture: boolean; motif: "role" | "reference-protegee" | "verrou" | null };
  entrees: { toolId: string; droit: "lecture" | "ecriture"; autorise: boolean }[];
}
export const api = {
  /** Études du projet ; `archives` : archivées comprises. */
  studioStudies: (p: string, archives?: boolean) => request<{ studies: StudioStudySummary[]; exemple?: StudioExempleEtat | null }>(`${studioRoot(p)}${studioArchives(archives)}`),
  createStudioStudy: (p: string, name: string, requestId?: string) => request<StudioContext>(studioRoot(p), { method: "POST", body: JSON.stringify(requestId ? { name, requestId } : { name }) }),
  /** Étude exemple d'un projet issu de l'exemple P.118 (propriétaire) : créée ou reprise (`created`), sinon renvoyée telle quelle. */
  installStudioExample: (p: string) => request<{ created: boolean; etude: StudioStudyDetail; rapport: StudioExempleRapport }>(`/projects/${encodeURIComponent(p)}/studio/exemple`, { method: "POST" }),
  studioStudy: (p: string, s: string, archives?: boolean) => request<StudioStudyDetail>(`${studioStudyPath(p, s)}${studioArchives(archives)}`),
  studioVariants: (p: string, s: string, archives?: boolean) => request<{ variants: StudioVariantSummary[] }>(`${studioStudyPath(p, s)}/variants${studioArchives(archives)}`),
  /** Nouvelle variante : document vide, ou copie d'une révision d'une variante de l'étude (`from`, dérivation). */
  createStudioVariant: (p: string, s: string, name: string, requestId?: string, from?: StudioDerivation) => request<StudioContext>(`${studioStudyPath(p, s)}/variants`, { method: "POST", body: JSON.stringify({ name, ...(requestId ? { requestId } : {}), ...(from ?? {}) }) }),
  renameStudioStudy: (p: string, s: string, name: string) => request<StudioStudyDetail>(studioStudyPath(p, s), { method: "PATCH", body: JSON.stringify({ name }) }),
  /** Archive (sans suppression) ou désarchive une étude. */
  setStudioStudyWorkflowPhase: (p: string, s: string, phase: StudioPhaseWorkflow | null) => request<StudioStudyDetail>(`${studioStudyPath(p, s)}/workflow`, { method: "PATCH", body: JSON.stringify({ phase }) }),
  setStudioStudyArchived: (p: string, s: string, archived: boolean) => request<StudioStudyDetail>(`${studioStudyPath(p, s)}/${archived ? "archive" : "unarchive"}`, { method: "POST" }),
  renameStudioVariant: (p: string, s: string, v: string, name: string) => request<{ variant: StudioVariantSummary; studyArchived: boolean }>(studioVariantPath(p, s, v), { method: "PATCH", body: JSON.stringify({ name }) }),
  setStudioVariantArchived: (p: string, s: string, v: string, archived: boolean) => request<{ variant: StudioVariantSummary; studyArchived: boolean }>(`${studioVariantPath(p, s, v)}/${archived ? "archive" : "unarchive"}`, { method: "POST" }),
  studioContext: (p: string, s: string, v: string) => request<StudioContext>(studioVariantPath(p, s, v)),
  studioRevisions: (p: string, s: string, v: string) => request<{ revisions: StudioRevisionSummary[] }>(`${studioVariantPath(p, s, v)}/revisions`),
  /** Révision historique : toujours en lecture seule (`canWrite` faux côté serveur). */
  studioRevision: (p: string, s: string, v: string, r: string) => request<StudioContext>(`${studioVariantPath(p, s, v)}/revisions/${encodeURIComponent(r)}`),
  /** Comparaison lecture seule de deux côtés de la même étude (`variantId` ou `variantId:revisionId`), calculée par le serveur. */
  studioCompare: (p: string, s: string, from: string, to: string) => request<StudioComparison>(`${studioStudyPath(p, s)}/compare?${new URLSearchParams({ from, to })}`),
  /** Fusion de variantes (lot W3-D) : aperçu (lecture), application (révision `variant-merge` de la cible), annulation. */
  studioFusionApercu: (p: string, s: string, v: string, sourceVariantId: string, resolutions?: Record<string, StudioCoteFusion>) => request<StudioFusionLue>(`${studioVariantPath(p, s, v)}/fusion/apercu`, { method: "POST", body: JSON.stringify({ sourceVariantId, ...(resolutions ? { resolutions } : {}) }) }),
  studioFusionAppliquer: (p: string, s: string, v: string, corps: StudioFusionCorps) => request<StudioFusionEcrite>(`${studioVariantPath(p, s, v)}/fusion`, { method: "POST", body: JSON.stringify(corps) }),
  studioFusionAnnuler: (p: string, s: string, v: string, requestId: string, revisionId: string) => request<StudioFusionEcrite>(`${studioVariantPath(p, s, v)}/fusion/annulation`, { method: "POST", body: JSON.stringify({ requestId, revisionId }) }),
  /** Fils de commentaires de la variante, dans l'ordre des fils (origine puis réponses). */
  studioComments: (p: string, s: string, v: string) => request<StudioCommentsView>(`${studioVariantPath(p, s, v)}/comments`),
  /** Promotion d'un commentaire d'origine en observation (auteur ou propriétaire). */
  createStudioObservation: (p: string, s: string, v: string, commentId: string, input: StudioObservationInput) => request<StudioObservation & { replayed: boolean }>(`${studioVariantPath(p, s, v)}/comments/${encodeURIComponent(commentId)}/observation`, { method: "POST", body: JSON.stringify(input) }),
  /** Passage d'une observation (corriger, recontroler, cloturer, rouvrir), journalisé par le serveur. */
  transitionStudioObservation: (p: string, s: string, v: string, commentId: string, input: StudioObservationTransitionInput) => request<StudioObservation & { replayed: boolean }>(`${studioVariantPath(p, s, v)}/comments/${encodeURIComponent(commentId)}/observation/transitions`, { method: "POST", body: JSON.stringify(input) }),
  /** Nouveau commentaire ou réponse ; `requestId` : un renvoi rend le même commentaire, sans doublon. */
  createStudioComment: (p: string, s: string, v: string, input: StudioCommentInput) => request<StudioComment & { replayed: boolean }>(`${studioVariantPath(p, s, v)}/comments`, { method: "POST", body: JSON.stringify(input) }),
  deleteStudioComment: (p: string, s: string, v: string, id: string) => request<void>(`${studioVariantPath(p, s, v)}/comments/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Audience d'un fil Studio (auteur ou propriétaire), journalisée par le serveur. */
  setStudioCommentAudience: (p: string, s: string, v: string, id: string, audience: CommentAudience) =>
    request<StudioComment>(`${studioVariantPath(p, s, v)}/comments/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ audience }) }),
  studioCommands: (p: string, s: string, v: string, envelope: StudioEnvelope) => request<StudioContext & { replayed: boolean }>(`${studioVariantPath(p, s, v)}/commands`, { method: "POST", body: JSON.stringify(envelope) }),
  /** Étapes du Parcours rattachées à l'étude et étapes du projet proposées (libellés relus du serveur). */
  studioStudySteps: (p: string, s: string) => request<StudioStudySteps>(`${studioStudyPath(p, s)}/steps`),
  /** Remplace la liste complète des étapes rattachées (idempotent) ; droit de modification requis. */
  setStudioStudySteps: (p: string, s: string, steps: number[]) => request<StudioStudySteps>(`${studioStudyPath(p, s)}/steps`, { method: "PUT", body: JSON.stringify({ steps }) }),
  /** Site de l'étude (référence GeoData reprise) et études d'analyse dont la reprendre. */
  studioEtudeSite: (p: string, s: string) => request<StudioEtudeSite>(`${studioStudyPath(p, s)}/site`),
  /** Reprend (ou remplace) la référence de site d'une étude d'analyse rattachée, à la révision attendue. */
  reprendreStudioEtudeSite: (p: string, s: string, corps: { etudeAnalyseId: string; revisionAnalyse: number; expectedRevision: number }) =>
    request<StudioEtudeSite>(`${studioStudyPath(p, s)}/site`, { method: "PUT", body: JSON.stringify(corps) }),
  /** Retire la référence reprise, à la révision attendue. */
  retirerStudioEtudeSite: (p: string, s: string, expectedRevision: number) =>
    request<StudioEtudeSite>(`${studioStudyPath(p, s)}/site`, { method: "DELETE", body: JSON.stringify({ expectedRevision }) }),
  /** Études Studio rattachées à une étape du Parcours. */
  studioStudiesOfStep: (p: string, step: number) => request<{ studies: { id: string; name: string }[] }>(`/projects/${encodeURIComponent(p)}/studio/steps/${step}/studies`),
  /** Publications d'une étude (tous statuts, plus récentes d'abord). */
  studioPublications: (p: string, s: string) => request<{ publications: StudioPublication[] }>(`${studioStudyPath(p, s)}/publications`),
  /** Détail d'une publication avec son journal. */
  studioPublication: (p: string, s: string, id: string) => request<StudioPublication>(studioPublicationPath(p, s, id)),
  /** Nouvelle publication `travail` d'une révision (tête par défaut) ; `requestId` : renvoi sans doublon. */
  createStudioPublication: (p: string, s: string, v: string, input: { title?: string; revisionId?: string; coordinatedVariantIds?: string[]; contenu?: "complet" | "dessin-2d" | "dossier-conception"; dossierId?: string; presentations?: Record<string, "document-independant" | "extrait-synchronise">; usage?: string; comment?: string; requestId?: string }) => request<StudioPublication & { replayed: boolean }>(`${studioVariantPath(p, s, v)}/publications`, { method: "POST", body: JSON.stringify(input) }),
  /** Transition (soumettre, approuver, refuser, diffuser, retirer) ; l'approbation porte revisionId + documentHash examinés. */
  transitionStudioPublication: (p: string, s: string, id: string, action: StudioPublicationTransition, input: StudioPublicationTransitionInput) => request<StudioPublication>(`${studioPublicationPath(p, s, id)}/${action}`, { method: "POST", body: JSON.stringify(input) }),
  /** Délégations d'approbation visibles (EX-085) : toutes pour le propriétaire, sinon celles dont on est délégant ou délégué. */
  studioDelegations: (p: string) => request<{ delegations: StudioDelegation[] }>(`/projects/${encodeURIComponent(p)}/studio/delegations`),
  createStudioDelegation: (p: string, input: StudioDelegationInput) => request<StudioDelegation & { replayed: boolean }>(`/projects/${encodeURIComponent(p)}/studio/delegations`, { method: "POST", body: JSON.stringify(input) }),
  revokeStudioDelegation: (p: string, id: string, reason: string) => request<StudioDelegation>(`/projects/${encodeURIComponent(p)}/studio/delegations/${encodeURIComponent(id)}/revoquer`, { method: "POST", body: JSON.stringify({ reason }) }),
  /** OP-6 : aperçu de l'auto-contrôle de l'utilisateur courant avant d'approuver. */
  studioApprovalCheck: (p: string, s: string, id: string) => request<ControleApprobation>(`${studioPublicationPath(p, s, id)}/controle-approbation`),
  /** Feuilles composées de l'étude (E.3-02), provenance recalculée par le serveur. */
  studioSheets: (p: string, s: string) => request<{ sheets: StudioSheet[]; canWrite: boolean }>(`${studioStudyPath(p, s)}/sheets`),
  /** Nouvelle feuille sur une révision de la variante (tête par défaut) ; elle ne modifie jamais la planche. */
  createStudioSheet: (p: string, s: string, v: string, input: StudioSheetInput & { revisionId?: string; requestId?: string }) => request<StudioSheet & { replayed: boolean }>(`${studioVariantPath(p, s, v)}/sheets`, { method: "POST", body: JSON.stringify(input) }),
  /** Modification d'une feuille ; `revisionId` la réépingle sur une révision de sa variante. */
  updateStudioSheet: (p: string, s: string, id: string, input: Partial<StudioSheetInput> & { revisionId?: string }) => request<StudioSheet>(`${studioStudyPath(p, s)}/sheets/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  deleteStudioSheet: (p: string, s: string, id: string) => request<{ deleted: string }>(`${studioStudyPath(p, s)}/sheets/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Dossiers de conception de l'étude (E.3-03). */
  studioDossiers: (p: string, s: string) => request<{ dossiers: StudioDossier[] }>(`${studioStudyPath(p, s)}/dossiers`),
  createStudioDossier: (p: string, s: string, input: StudioDossierInput & { requestId?: string }) => request<StudioDossier & { replayed: boolean }>(`${studioStudyPath(p, s)}/dossiers`, { method: "POST", body: JSON.stringify(input) }),
  updateStudioDossier: (p: string, s: string, id: string, input: Partial<StudioDossierInput>) => request<StudioDossier>(`${studioStudyPath(p, s)}/dossiers/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  /** Vues de coupe enregistrées de l'étude (EX-075). */
  studioSectionViews: (p: string, s: string) => request<{ vues: StudioSectionView[] }>(`${studioStudyPath(p, s)}/section-views`),
  createStudioSectionView: (p: string, s: string, v: string, input: { definition: StudioVueCoupeDefinitionSaisie; revisionId?: string }) => request<StudioSectionView>(`${studioVariantPath(p, s, v)}/section-views`, { method: "POST", body: JSON.stringify(input) }),
  /** Définition, annotation propre (sans toucher au modèle) ou réépinglage explicite d'une vue de coupe. */
  updateStudioSectionView: (p: string, s: string, id: string, input: { definition?: StudioVueCoupeDefinitionSaisie; revisionId?: string; annotation?: { op: "ajouter" | "modifier"; annotation: StudioVueCoupeDefinitionSaisie["annotations"][number] } | { op: "retirer"; id: string } }) =>
    request<StudioSectionView>(`${studioStudyPath(p, s)}/section-views/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }),
  /** Dossier assemblé (feuilles, métré, fidélité, empreinte), recalculé par le serveur. */
  studioDossier: (p: string, s: string, id: string) => request<StudioDossier & { assembly: StudioDossierConception }>(`${studioStudyPath(p, s)}/dossiers/${encodeURIComponent(id)}`),
  /** Paquets diffusés du projet (pour le module Documents). */
  studioPackages: (p: string) => request<{ packages: (StudioPublication & { studyName: string })[] }>(`/projects/${encodeURIComponent(p)}/studio/publications`),
  /** Préférences d'outils Studio du compte (profil des barres, favoris, liste personnelle) ; le projet doit être lisible. */
  studioToolPreferences: (p: string) => request<StudioToolPreferences>(`/projects/${encodeURIComponent(p)}/studio/preferences/outils`),
  /** Remplace les préférences d'outils du compte ; un outil hors registre → 400 `unknown_tool`. */
  setStudioToolPreferences: (p: string, prefs: StudioToolPreferencesInput) => request<StudioToolPreferences>(`/projects/${encodeURIComponent(p)}/studio/preferences/outils`, { method: "PUT", body: JSON.stringify(prefs) }),
  /** Fichier de profil du compte (EX-034) ; 404 tant qu'aucun profil n'est enregistré. */
  exportStudioProfil: (p: string) => request<StudioProfilExporte>(`/projects/${encodeURIComponent(p)}/studio/preferences/outils/export`),
  /**
   * Importe un fichier de profil (EX-033, EX-034) : 403 `permission_non_conferee` (capacité exigeant un droit absent),
   * 409 `shortcut_conflict` (conflits nommés, rien d'écrit) ; `resolution: "ecarter"` importe sans les raccourcis en conflit.
   */
  importStudioProfil: (p: string, profil: unknown, resolution?: "ecarter") => request<StudioToolPreferences & { ecartes: StudioConflitRaccourci[] }>(`/projects/${encodeURIComponent(p)}/studio/preferences/outils/import`, { method: "POST", body: JSON.stringify(resolution ? { profil, resolution } : { profil }) }),
  /** Catalogue autorisé : droit réel d'exécution de chaque outil du manifeste pour le compte (lecture seule). */
  studioCatalogueOutils: (p: string) => request<StudioCatalogueAutorise>(`/projects/${encodeURIComponent(p)}/studio/preferences/catalogue`),
  /** Inscription (Issue #425) : même réponse pour toute adresse, aucune session ; le lien part par courriel. */
  register: (email: string) =>
    request<{ accepted: true; message: string }>("/auth/register", { method: "POST", body: JSON.stringify(withLocale({ email })) }),
  login: (email: string, password: string) =>
    request<LoginResult>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  me: () => request<CurrentUser>("/auth/me"),
  updateProfile: (displayName: string | null) => request<CurrentUser>("/auth/me", { method: "PATCH", body: JSON.stringify({ displayName }) }),

  listProjects: () => request<Project[]>("/projects"),
  /** Notifications dans l'application (accès reçus, commentaires des autres, réservations d'édition), relues des données datées. */
  listNotifications: () => request<NotificationsView>("/notifications"),
  markNotificationsSeen: () => request<{ seenAt: string }>("/notifications/seen", { method: "POST" }),
  /** Préférences de notification (types masqués, projets en sourdine), appliquées par le serveur à `/notifications`. */
  lirePreferencesNotification: () => request<NotificationPreferencesView>("/preferences/notifications"),
  enregistrerTypesMasques: (typesMasques: NotificationKind[]) =>
    request<NotificationPreferencesView>("/preferences/notifications", { method: "PUT", body: JSON.stringify({ typesMasques }) }),
  mettreProjetEnSourdine: (projectId: string, muet: boolean) =>
    request<NotificationPreferencesView>(`/preferences/notifications/projets/${encodeURIComponent(projectId)}`, { method: "PUT", body: JSON.stringify({ muet }) }),
  /** Ensembles d'affichage personnels de l'Atelier, synchronisés entre les appareils du compte (D-118). */
  lireEnsemblesPersonnels: () => request<EnsemblesPersonnels>("/preferences/atelier-ensembles"),
  enregistrerEnsemblesPersonnels: (ensembles: EnsemblesPersonnels["ensembles"], base: string | null) =>
    request<EnsemblesPersonnels>("/preferences/atelier-ensembles", { method: "PUT", body: JSON.stringify({ ensembles, base }) }),
  createProject: (code: string, name: string) =>
    request<Project>("/projects", { method: "POST", body: JSON.stringify({ code, name }) }),
  getProject: (id: string) => request<Project>(`/projects/${id}`),
  deleteProject: (id: string) => request<void>(`/projects/${id}`, { method: "DELETE" }),

  // R2 : planning métier authentifié et versionné. Aucune date fictive n'est enregistrée.
  getProjectPlanning: (projectId: string) => request<ProjectPlanning>(`/projects/${encodeURIComponent(projectId)}/planning`),
  saveProjectPlanningStep: (projectId: string, step: number, data: ProjectPlanningInput) =>
    request<ProjectPlanning>(`/projects/${encodeURIComponent(projectId)}/planning/steps/${step}`, { method: "PUT", body: JSON.stringify(data) }),
  publishProjectPlanningBaseline: (projectId: string, expectedRevision: number) =>
    request<ProjectPlanning>(`/projects/${encodeURIComponent(projectId)}/planning/baseline`, { method: "POST", body: JSON.stringify({ expectedRevision }) }),
  listProjectPlanningBaselines: (projectId: string) =>
    request<Omit<ProjectPlanningBaseline, "steps">[]>(`/projects/${encodeURIComponent(projectId)}/planning/baselines`),
  getProjectPlanningBaseline: (projectId: string, version: number) =>
    request<ProjectPlanningBaseline>(`/projects/${encodeURIComponent(projectId)}/planning/baselines/${version}`),

  listSteps: (projectId: string) => request<ParcoursStep[]>(`/projects/${projectId}/steps`),
  patchStep: (projectId: string, stepNumber: number, patch: { status?: ParcoursStepStatus; fields?: Record<string, ParcoursFieldValue>; baseline?: Record<string, ParcoursFieldValue> }) =>
    request<ParcoursStep>(`/projects/${projectId}/steps/${stepNumber}`, { method: "PATCH", body: JSON.stringify(patch) }),
  /** Sources de l'étape (pièces jointes) — module Projets et sources. */
  listStepFiles: (projectId: string, stepNumber: number) => request<StepFile[]>(`/projects/${projectId}/steps/${stepNumber}/files`),
  listProjectFiles: (projectId: string) => request<(StepFile & { stepNumber: number })[]>(`/projects/${projectId}/files`),
  uploadStepFile: async (projectId: string, stepNumber: number, file: File): Promise<StepFile> => {
    // Octets bruts + nom et type dans les en-têtes : aucun fichier n'est interprété par le serveur.
    const res = await fetch(`/projects/${projectId}/steps/${stepNumber}/files`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name), "X-File-Type": file.type || "application/octet-stream" },
      body: file,
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const code = (body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : null) ?? `http_${res.status}`;
      throw new ApiError(res.status, code, res.status === 413 ? "Fichier trop volumineux (25 Mo maximum)." : null, body);
    }
    return (body as { file: StepFile }).file;
  },
  /** Dessin technique / export de l'Atelier enregistré au catalogue des documents (niveau, vue, révision du modèle vérifiée par le serveur). */
  registerDrawingExport: async (projectId: string, input: { blob: Blob; fileName: string; kind: string; revision: number; levelId: string | null; levelName: string | null; view: Record<string, unknown> }): Promise<DrawingExportRecord> => {
    const res = await fetch(`/projects/${projectId}/documents/dessins`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-File-Name": encodeURIComponent(input.fileName),
        "X-File-Type": input.blob.type || "application/octet-stream",
        "X-Export-Kind": input.kind,
        "X-Model-Revision": String(input.revision),
        ...(input.levelId ? { "X-Export-Level": encodeURIComponent(input.levelId) } : {}),
        ...(input.levelName ? { "X-Export-Level-Name": encodeURIComponent(input.levelName) } : {}),
        "X-Export-View": encodeURIComponent(JSON.stringify(input.view)),
      },
      body: input.blob,
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const code = (body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : null) ?? `http_${res.status}`;
      const message = (body as { message?: unknown } | null)?.message;
      throw new ApiError(res.status, code, typeof message === "string" ? message : null, body);
    }
    return body as DrawingExportRecord;
  },
  /** Import IFC (lot 6) : le fichier brut est lu par le serveur (web-ifc), les produits deviennent des représentations importées. */
  importAtelierIfc: async (projectId: string, file: Blob, fileName: string, metresParUnite?: number): Promise<{ source: string; revision: number; lots: number; rapport: import("@parcours/atelier-model").RapportEchange }> => {
    const res = await fetch(`/projects/${projectId}/atelier/import-ifc`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(fileName), ...(metresParUnite === undefined ? {} : { "X-Ifc-Unite": String(metresParUnite) }) }, body: file });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const b = body as { erreur?: string; error?: string; message?: string; details?: { message?: string }[] } | null;
      throw new ApiError(res.status, b?.erreur ?? b?.error ?? `http_${res.status}`, b?.message ?? b?.details?.[0]?.message ?? null, body);
    }
    return body as { source: string; revision: number; lots: number; rapport: import("@parcours/atelier-model").RapportEchange };
  },
  /** Nuage de points (P2-7) : LAS / XYZ / PTS lu par le serveur, posé par la translation d'origine déclarée, journalisé. */
  importAtelierNuage: async (projectId: string, file: Blob, fileName: string, options: { niveauId: string; origine: { x: number; y: number; z: number }; nom?: string; coupeZ?: number | null; points?: number }): Promise<{ source: string; revision: number; lecture: { format: string; version: string | null; nombrePoints: number; retenus: number; pas: number; bornes: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; avertissements: string[] } }> => {
    const headers: Record<string, string> = { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(fileName), "X-Nuage-Niveau": options.niveauId, "X-Nuage-Origine": encodeURIComponent(JSON.stringify(options.origine)) };
    if (options.nom) headers["X-Nuage-Nom"] = encodeURIComponent(options.nom);
    if (options.coupeZ !== undefined && options.coupeZ !== null) headers["X-Nuage-Coupe"] = String(options.coupeZ);
    if (options.points) headers["X-Nuage-Points"] = String(options.points);
    const res = await fetch(`/projects/${projectId}/atelier/nuages`, { method: "POST", credentials: "include", headers, body: file });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const b = body as { erreur?: string; error?: string; message?: string; details?: { message?: string }[] } | null;
      throw new ApiError(res.status, b?.erreur ?? b?.error ?? `http_${res.status}`, b?.message ?? b?.details?.[0]?.message ?? null, body);
    }
    return body as never;
  },
  deleteDrawingExport: (projectId: string, exportId: string) => request<void>(`/projects/${projectId}/documents/dessins/${encodeURIComponent(exportId)}`, { method: "DELETE" }),
  stepFileUrl: (projectId: string, stepNumber: number, fileId: string) => `/projects/${projectId}/steps/${stepNumber}/files/${encodeURIComponent(fileId)}`,
  deleteStepFile: (projectId: string, stepNumber: number, fileId: string) => request<void>(`/projects/${projectId}/steps/${stepNumber}/files/${encodeURIComponent(fileId)}`, { method: "DELETE" }),
  /** Bibliothèque des bâtiments et cas de programme appliqué. */
  getBuildingLibrary: () => request<BuildingLibraryIndex>("/library/buildings"),
  getBuildingCase: (id: string) => request<BuildingCaseDetail>(`/library/buildings/${encodeURIComponent(id)}`),
  applyProgrammeCase: (projectId: string, input: ApplyProgrammeCaseInput) =>
    request<ProgrammeView & { applied: { revision: number; conflicts: number } }>(`/projects/${projectId}/programme/case`, { method: "POST", body: JSON.stringify(input) }),
  /** « Adopter cette proposition » : l'écart n° `index` — le champ conservé prend le texte proposé, l'ancien est archivé. */
  adoptProgrammeConflict: (projectId: string, index: number) => request<ProgrammeView & { adopted: ProgrammeFieldConflict }>(`/projects/${projectId}/programme/conflicts/${index}/adopt`, { method: "POST" }),
  patchProgrammeSpace: (projectId: string, spaceId: string, patch: { quantity?: number | string; unitArea?: number | string }) =>
    request<ProgrammeView>(`/projects/${projectId}/programme/case/spaces/${encodeURIComponent(spaceId)}`, { method: "PATCH", body: JSON.stringify(patch) }),
  /** « Comparer au modèle dessiné » : liaisons ligne ↔ zone par identifiant (`modelView` / `linkRoom`). */
  getProgrammeModelLinks: (projectId: string) => request<ProgrammeModelLinksView>(`/projects/${projectId}/programme/model-links`),
  linkProgrammeRoom: (projectId: string, spaceId: string, roomId: string) =>
    request<{ ok: true }>(`/projects/${projectId}/programme/case/links`, { method: "POST", body: JSON.stringify({ spaceId, roomId }) }),
  unlinkProgrammeRoom: (projectId: string, spaceId: string, roomId: string) =>
    request<void>(`/projects/${projectId}/programme/case/links/${encodeURIComponent(spaceId)}/${encodeURIComponent(roomId)}`, { method: "DELETE" }),
  /** Registre des hypothèses : statut, responsable, preuve / motif (`hypothesisView`). */
  patchProgrammeHypothesis: (projectId: string, hypothesisId: string, patch: { status?: string; owner?: string; proof?: string }) =>
    request<ProgrammeHypothesesView>(`/projects/${projectId}/programme/case/hypotheses/${encodeURIComponent(hypothesisId)}`, { method: "PATCH", body: JSON.stringify(patch) }),
  /** Transfert surfacique à total constant (étape 07) : comparaison avant / après, puis application sur la même empreinte. */
  previewProgrammeTransfer: (projectId: string, input: { from: string; to: string; amount: string | number; reason: string }) =>
    request<SurfaceTransferView>(`/projects/${projectId}/programme/case/transfer/preview`, { method: "POST", body: JSON.stringify(input) }),
  applyProgrammeTransfer: (projectId: string, transfer: SurfaceTransferView) =>
    request<ProgrammeView & { transfer: { total: number | null; revision: number } }>(`/projects/${projectId}/programme/case/transfer`, { method: "POST", body: JSON.stringify(transfer) }),
  /** « Essayer une autre répartition en copie » (`copy()` de l'exemple résolu) : un nouveau projet modifiable, la référence intacte. */
  copyProject: (projectId: string, name?: string) =>
    request<{ id: string; code: string; name: string; warnings: string[] }>(`/projects/${projectId}/copies`, { method: "POST", body: JSON.stringify(name ? { name } : {}) }),
  /** Site de projet (base dédiée `sites_*`) rattaché au projet pour le compte connecté, ou `null`. */
  getSiteProjet: (projectId: string) => request<{ site: SiteProjetResume | null; retour?: RetourSite | null }>(`/projects/${projectId}/steps/1/site/site-projet`),
  /** « Enregistrer comme site de projet » : parcelle, données du site et altimétrie de l'étape 01 rangées dans la base des sites. */
  enregistrerSiteProjet: (projectId: string) => request<{ site: SiteProjetResume | null; cree: boolean }>(`/projects/${projectId}/steps/1/site/site-projet`, { method: "POST", body: "{}" }),
  /** « Ouvrir un site… » : la parcelle, les données et l'altimétrie d'un site du compte remplissent l'étape 01. */
  ouvrirSiteProjet: (projectId: string, demande: { siteId: string; revisionAttendue: number }) =>
    request<OuvertureSite>(`/projects/${projectId}/steps/1/site/site-projet/ouvrir`, { method: "POST", body: JSON.stringify(demande) }),
  /** « Revenir à l'état d'avant » : défait la dernière ouverture d'un site, sur l'état que l'écran a lu. */
  revenirAvantSite: (projectId: string, demande: { etat: string; confirme: boolean }) =>
    request<RetourSiteFait>(`/projects/${projectId}/steps/1/site/site-projet/revenir`, { method: "POST", body: JSON.stringify(demande) }),
  putSiteObservations: (projectId: string, input: SiteObservationsInput) =>
    request<ParcoursStep>(`/projects/${projectId}/steps/1/site`, { method: "PUT", body: JSON.stringify(input) }),
  /** « Collecter centre + sommets » : les altitudes reçues du service (contrôlées par le navigateur) deviennent l'altimétrie du site. */
  putSiteElevation: (projectId: string, points: [number, number, number][]) => request<ParcoursStep>(`/projects/${projectId}/steps/1/site/elevation`, { method: "PUT", body: JSON.stringify({ points }) }),
  /** « Collecter l'altitude indicative du centre » (bilan du bâtiment). */
  putCenterElevation: (projectId: string, point: [number, number, number]) => request<DesignReviewView>(`/projects/${projectId}/design-review/elevation`, { method: "PUT", body: JSON.stringify({ point }) }),
  decideHarmonie: (projectId: string, stepNumber: number, proposalId: string, input: HarmonieDecisionInput & { expectedVersion?: number }) =>
    request<ParcoursStep>(`/projects/${projectId}/steps/${stepNumber}/harmonie/${encodeURIComponent(proposalId)}`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** « Actualiser les propositions » : révision +1 sur les données courantes, choix conservés pour réexamen. */
  generateHarmonie: (projectId: string, stepNumber: number) => request<ParcoursStep>(`/projects/${projectId}/steps/${stepNumber}/harmonie/generate`, { method: "POST" }),
  /** « Sauvegarder projet JSON » (`Parcours_V7_<nom>.json`). */
  projectArchiveUrl: (projectId: string) => `/projects/${projectId}/archive`,
  /** « Importer projet JSON » : archive Fadi ou export du logiciel existant (Parcours V6 / V7, base V5) → nouveaux projets. */
  importProjectArchive: async (file: File): Promise<ImportedProjects> => {
    const res = await fetch("/projects/import", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: file });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const code = (body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : null) ?? `http_${res.status}`;
      const message = body && typeof body === "object" && "message" in body ? String((body as { message: unknown }).message) : null;
      throw new ApiError(res.status, code, message, body);
    }
    return body as ImportedProjects;
  },
  /** Bilan Harmonie du bâtiment conçu (étapes 10 / 11). */
  getDesignReview: (projectId: string) => request<DesignReviewView>(`/projects/${projectId}/design-review`),
  getConceptPreview: (projectId: string) => request<ConceptPreview>(`/projects/${projectId}/design-review/apercu`),
  getDesignReviewStatus: (projectId: string) => request<ConceptPreview["validation"] & { computedAt: string }>(`/projects/${encodeURIComponent(projectId)}/design-review/status`),
  getAnalyses: (projectId: string) => request<AnalysesView>(`/projects/${projectId}/analyses`),
  getDocuments: (projectId: string) => request<DocumentsView>(`/projects/${projectId}/documents`),
  getCollaboration: (projectId: string) => request<CollaborationView>(`/projects/${projectId}/collaboration`),
  getHistory: (projectId?: string, signal?: AbortSignal) => request<HistoryView>(projectId ? `/projects/${encodeURIComponent(projectId)}/history` : "/projects/history", { signal }),
  listComments: (projectId: string, stepNumber: number | null) => request<ProjectComment[]>(`/projects/${projectId}/collaboration/comments${stepNumber === null ? "" : `?step=${stepNumber}`}`),
  addComment: (projectId: string, body: string, stepNumber: number | null, parentId: string | null = null, atelierRevision: number | null = null, audience?: CommentAudience) =>
    request<ProjectComment>(`/projects/${projectId}/collaboration/comments`, { method: "POST", body: JSON.stringify({ body, stepNumber, parentId, ...(atelierRevision !== null ? { atelierRevision } : {}), ...(audience ? { audience } : {}) }) }),
  /** Audience d'un fil (auteur ou propriétaire), journalisée par le serveur. */
  setCommentAudience: (projectId: string, commentId: string, audience: CommentAudience) =>
    request<ProjectComment>(`/projects/${projectId}/collaboration/comments/${encodeURIComponent(commentId)}`, { method: "PATCH", body: JSON.stringify({ audience }) }),
  deleteComment: (projectId: string, commentId: string) => request<void>(`/projects/${projectId}/collaboration/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" }),
  /** Partage : membres et rôles (propriétaire seulement pour inviter, changer, retirer ; un membre peut se retirer lui-même). */
  listMembers: (projectId: string) => request<MembersView>(`/projects/${projectId}/members`),
  /** Phase 3 (OP-D2 a) : 202 `InvitationCreated`, à accepter par l'identité visée ; compte déjà membre : 200 `ProjectMember` (rôle changé). */
  inviteMember: (projectId: string, input: InvitationInput) => request<ProjectMember | InvitationCreated>(`/projects/${projectId}/members`, { method: "POST", body: JSON.stringify(withLocale(input)) }),
  /** Aperçu de l'accès résultant, sans rien écrire (phase 3). */
  previewInvitation: (projectId: string, input: InvitationInput) => request<{ preview: InvitationPreview }>(`/projects/${projectId}/members/preview`, { method: "POST", body: JSON.stringify(input) }),
  /** Représentant mandaté d'une organisation partie (reliquat de la phase 5) : aperçu puis invitation, propriétaire seulement. */
  previewMandateInvitation: (projectId: string, mandateId: string, input: MandateInvitationInput) =>
    request<{ preview: InvitationPreview }>(`/projects/${projectId}/members/mandates/${encodeURIComponent(mandateId)}/preview`, { method: "POST", body: JSON.stringify(input) }),
  inviteRepresentative: (projectId: string, mandateId: string, input: MandateInvitationInput) =>
    request<InvitationCreated>(`/projects/${projectId}/members/mandates/${encodeURIComponent(mandateId)}`, { method: "POST", body: JSON.stringify(withLocale(input)) }),
  /** Échéance de l'accès d'un membre (null : sans échéance). */
  setMemberAccessExpiry: (projectId: string, userId: string, accessExpiresAt: string | null) => request<ProjectMember>(`/projects/${projectId}/members/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ accessExpiresAt }) }),
  setMemberRole: (projectId: string, userId: string, role: MemberRole) => request<ProjectMember>(`/projects/${projectId}/members/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ role }) }),
  /** Export accordé ou retiré à un lecteur (propriétaire seulement, journalisé). */
  setMemberExport: (projectId: string, userId: string, canExport: boolean) => request<ProjectMember>(`/projects/${projectId}/members/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ canExport }) }),
  removeMember: (projectId: string, userId: string) => request<void>(`/projects/${projectId}/members/${encodeURIComponent(userId)}`, { method: "DELETE" }),
  /** Transfert de propriété à un membre (propriétaire seulement) : vous restez éditeur. */
  transferOwnership: (projectId: string, userId: string) => request<MembersView>(`/projects/${projectId}/members/${encodeURIComponent(userId)}/propriete`, { method: "POST" }),
  /** Verrou d'édition optionnel : réserver / prolonger (423 si quelqu'un d'autre le détient), rendre la main (ou libérer, propriétaire). */
  getLock: (projectId: string) => request<{ lock: EditingLock | null; yours: boolean }>(`/projects/${projectId}/lock`),
  reserveEditing: (projectId: string) => request<{ lock: EditingLock; yours: true }>(`/projects/${projectId}/lock`, { method: "PUT" }),
  releaseEditing: (projectId: string) => request<void>(`/projects/${projectId}/lock`, { method: "DELETE" }),
  /** Documents produits par le serveur (production enregistrée) : plan de lecture d'un niveau, tableau des surfaces, programme, fiches de l'exemple. */
  documentUrl: (projectId: string, doc: "surfaces" | "programme" | "fiches" | "dossier-exemple") => `/projects/${projectId}/documents/${doc}`,
  /** « Dossier complet de l’exemple » (`fullReport` de p118-resolved-app, `P118_Exemple_Resolu_V8_19.html`) — projets issus de l'exemple P.118. */
  exampleReportUrl: (projectId: string) => `/projects/${projectId}/documents/dossier-exemple`,
  planUrl: (projectId: string, levelId: string) => `/projects/${projectId}/documents/plan/${encodeURIComponent(levelId)}`,
  refreshDesignReview: (projectId: string) => request<DesignReviewView>(`/projects/${projectId}/design-review/review`, { method: "POST" }),
  designReportUrl: (projectId: string) => `/projects/${projectId}/design-review/rapport`,
  putCompass: (projectId: string, input: CompassInput) => request<DesignReviewView>(`/projects/${projectId}/design-review/compass`, { method: "PUT", body: JSON.stringify(input) }),
  /** « Enregistrer comme observation déclarée » (contexte extérieur, 20 caractères minimum ; 422 sinon). */
  putSiteObservation: (projectId: string, note: string) => request<DesignReviewView>(`/projects/${projectId}/design-review/observation`, { method: "PUT", body: JSON.stringify({ note }) }),
  /** « Rapport de cette étape » (`Harmonie_Etape_NN_V7.html`) ou, sans étape, la synthèse des choix du projet (`Harmonie_Choix_Parcours_V7.html`). */
  harmonieReportUrl: (projectId: string, stepNumber: number | null) => (stepNumber === null ? `/projects/${projectId}/steps/harmonie/rapport` : `/projects/${projectId}/steps/${stepNumber}/harmonie/rapport`),
  listParcels: (projectId: string) => request<{ files: ParcelFileMeta[]; initialized: boolean; transmission: ParcelTransmission | null }>(`/projects/${projectId}/parcels`),
  /** Transmet la parcelle capturée dans l'outil (ou, sans `data`, le fichier enregistré) au modèle ; `keepalive` pour la transmission avant de quitter l'étape. */
  transmitParcel: (projectId: string, parcelId: string, data?: unknown) => {
    const body = JSON.stringify(data === undefined ? {} : { data });
    // `keepalive` est plafonné à 64 ko par les navigateurs (même seuil que l'outil Parcelle).
    return request<{ transmission: ParcelTransmission }>(`/projects/${projectId}/parcels/${encodeURIComponent(parcelId)}/transmit`, { method: "POST", body, keepalive: body.length < 60000 });
  },
  getProgramme: (projectId: string) => request<ProgrammeView>(`/projects/${projectId}/programme`),
  putProgramme: (projectId: string, rep: { type: string; baseArea: number | null; mode: ProgrammeMode; custom: Record<string, number | null> }) =>
    request<ProgrammeView>(`/projects/${projectId}/programme`, { method: "PUT", body: JSON.stringify(rep) }),

  listExamples: () => request<ParcoursExample[]>("/examples"),
  importExample: (exampleId: string) =>
    request<Project>(`/examples/${exampleId}/import`, { method: "POST" }),

  // --- Atelier Fadi typé (cahier des charges §5.4) ---
  getAtelierModelARevision: (projectId: string, revision: number) => request<AtelierModelResponse & { revisionCourante: number; lectureSeule: true }>(`/projects/${projectId}/atelier/model?revision=${revision}`),
  getAtelierHistoriqueObjet: (projectId: string, objetId: string) => request<{ objetId: string; existe: boolean; classe: string | null; entrees: { journalId: string; revision: number; kind: string; label: string; action: "cree" | "modifie" | "supprime"; auteur: string | null; date: string; successeurs: string[] }[] }>(`/projects/${projectId}/atelier/objets/${encodeURIComponent(objetId)}/historique`),
  getAtelierReferencesExternes: (projectId: string, traits = true) => request<{ revision: number; references: ReferenceExterneEtat[] }>(`/projects/${projectId}/atelier/references-externes${traits ? "" : "?traits=non"}`),
  getAtelierMiseAJourReference: (projectId: string, refId: string) =>
    request<{
      epinglee: { id: string; nom: string; revision: number; empreinte: string };
      derniere: { id: string; nom: string; revision: number; empreinte: string };
      niveauSourcePresent: boolean;
      identique: boolean;
      differences: { ajoutes: number; supprimes: number; modifies: number; site: boolean; niveaux: { ajoutes: string[]; supprimes: string[]; modifies: string[] }; objets: { id: string; classe: string; niveauId: string | null; action: string; champs?: string[] }[] };
      representation: { avant: string; apres: string; change: boolean; traitsAvant: number; traitsApres: number };
    }>(`/projects/${projectId}/atelier/references-externes/${encodeURIComponent(refId)}/mise-a-jour`),
  apercuRepriseAtelier: (projectId: string, body: RepriseDemande) => request<{ rapport: import("@parcours/atelier-model").RapportReprise; vide: boolean; ajouts: Record<string, number> }>(`/projects/${projectId}/atelier/reprise/apercu`, { method: "POST", body: JSON.stringify(body) }),
  repriseAtelier: (projectId: string, body: RepriseDemande & { empreinteSource: string; requestId: string; baseRevision: number }) => request<{ revision: number }>(`/projects/${projectId}/atelier/reprise`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierModel: (projectId: string) => request<AtelierModelResponse>(`/projects/${projectId}/atelier/model`),
  getAtelierJournal: (projectId: string, apres: number) => request<AtelierJournalResponse>(`/projects/${projectId}/atelier/journal?apres=${apres}`),
  // --- Lot 7 : versions, variantes, publications, verrous, collisions ---
  getAtelierVersions: (projectId: string) => request<{ revision: number; versions: AtelierVersion[] }>(`/projects/${projectId}/atelier/versions`),
  postAtelierVersion: (projectId: string, body: { nom: string; description?: string; revision?: number }) => request<AtelierVersion>(`/projects/${projectId}/atelier/versions`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierVersion: (projectId: string, versionId: string) => request<AtelierVersion & { modele: import("@parcours/atelier-model").ModeleAtelier }>(`/projects/${projectId}/atelier/versions/${encodeURIComponent(versionId)}`),
  restaurerAtelierVersion: (projectId: string, versionId: string, body: { requestId: string; baseRevision: number }) => request<{ revision: number; inchange?: boolean }>(`/projects/${projectId}/atelier/versions/${encodeURIComponent(versionId)}/restaurer`, { method: "POST", body: JSON.stringify(body) }),
  comparerAtelier: (projectId: string, de: string, a = "courante") => request<{ de: { libelle: string; revision: number }; a: { libelle: string; revision: number }; difference: import("@parcours/atelier-model").DifferenceModeles }>(`/projects/${projectId}/atelier/comparer?de=${encodeURIComponent(de)}&a=${encodeURIComponent(a)}`),
  getAtelierVariantes: (projectId: string) => request<AtelierVariantes>(`/projects/${projectId}/atelier/variantes`),
  postAtelierVariante: (projectId: string, nom: string) => request<{ id: string; name: string; nom: string; forkRevision: number }>(`/projects/${projectId}/atelier/variantes`, { method: "POST", body: JSON.stringify({ nom }) }),
  getAtelierFusion: (troncId: string, varianteId: string) => request<AtelierFusionEssai>(`/projects/${troncId}/atelier/variantes/${encodeURIComponent(varianteId)}/fusion`),
  postAtelierFusion: (troncId: string, varianteId: string, body: { baseRevision: number; strategie: "refuser-conflits" | "variante-prioritaire" }) => request<{ revision: number; lots: number }>(`/projects/${troncId}/atelier/variantes/${encodeURIComponent(varianteId)}/fusion`, { method: "POST", body: JSON.stringify(body) }),
  /** Mise à jour d'une variante depuis son tronc (D-136) : essai, puis rejeu validé dans la variante. */
  getAtelierMiseAJour: (troncId: string, varianteId: string) => request<AtelierMiseAJourEssai>(`/projects/${troncId}/atelier/variantes/${encodeURIComponent(varianteId)}/mise-a-jour`),
  postAtelierMiseAJour: (troncId: string, varianteId: string, body: { baseRevision: number; strategie: "refuser-conflits" | "tronc-prioritaire" }) => request<{ revision: number; lots: number }>(`/projects/${troncId}/atelier/variantes/${encodeURIComponent(varianteId)}/mise-a-jour`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierPublications: (projectId: string) => request<{ publications: AtelierPublicationResume[] }>(`/projects/${projectId}/atelier/publications`),
  postAtelierPublication: (projectId: string, body: { nom: string; versionId?: string }) => request<AtelierPublication>(`/projects/${projectId}/atelier/publications`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierPublication: (projectId: string, publicationId: string) => request<AtelierPublication & { base: string; ecarts: { catalogue: string; publie: string; actuel: string }[]; version: { nom: string; revision: number; empreinte: string }; niveaux?: { id: string; nom: string }[]; repere?: { crs: string; origineLocale: { x: number; y: number } } | null }>(`/projects/${projectId}/atelier/publications/${encodeURIComponent(publicationId)}`),
  restaurerAtelierPublication: (projectId: string, publicationId: string, body: { requestId: string; baseRevision: number }) => request<{ revision: number; inchange?: boolean; ecartsCatalogues?: { catalogue: string }[] }>(`/projects/${projectId}/atelier/publications/${encodeURIComponent(publicationId)}/restaurer`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierVerrous: (projectId: string) => request<{ verrous: AtelierVerrou[] }>(`/projects/${projectId}/atelier/verrous`),
  postAtelierVerrous: (projectId: string, body: { cles: string[]; motif?: string; minutes?: number }) => request<{ cles: string[]; expiresAt: string }>(`/projects/${projectId}/atelier/verrous`, { method: "POST", body: JSON.stringify(body) }),
  transfererAtelierVerrou: (projectId: string, cle: string, email: string) => request<{ cle: string; auteur: string; expiresAt: string }>(`/projects/${projectId}/atelier/verrous/${encodeURIComponent(cle)}/transferer`, { method: "POST", body: JSON.stringify({ email }) }),
  deleteAtelierVerrou: (projectId: string, cle: string) => request<void>(`/projects/${projectId}/atelier/verrous/${encodeURIComponent(cle)}`, { method: "DELETE" }),
  // --- Lot 8 : scripts et assistant ---
  getAtelierScripts: (projectId: string) => request<{ integres: AtelierScript[]; projet: (AtelierScript & { versions: number })[] }>(`/projects/${projectId}/atelier/scripts`),
  postAtelierScript: (projectId: string, script: unknown) => request<AtelierScript>(`/projects/${projectId}/atelier/scripts`, { method: "POST", body: JSON.stringify({ script }) }),
  essayerAtelierScript: (projectId: string, scriptId: string, body: { parametres: Record<string, unknown>; version?: number }) => request<{ commandes: unknown[]; effets: import("@parcours/atelier-model").Effets; documentsARecalculer: { kind: string; label: string }[]; revision: number }>(`/projects/${projectId}/atelier/scripts/${encodeURIComponent(scriptId)}/essai`, { method: "POST", body: JSON.stringify(body) }),
  executerAtelierScript: (projectId: string, scriptId: string, body: { parametres: Record<string, unknown>; version?: number; requestId: string; baseRevision: number }) => request<{ revision: number }>(`/projects/${projectId}/atelier/scripts/${encodeURIComponent(scriptId)}/executer`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierGraphes: (projectId: string) => request<{ integres: AtelierGraphe[]; projet: AtelierGraphe[]; regles: string }>(`/projects/${projectId}/atelier/graphes`),
  proposerAtelierGraphe: (projectId: string, grapheId: string, body: { parametres: Record<string, unknown>; niveauId?: string | null }) => request<AtelierProposition & { documentsARecalculer: { kind: string; label: string }[]; graphe: { id: string; nom: string; version: number } }>(`/projects/${projectId}/atelier/graphes/${encodeURIComponent(grapheId)}/proposer`, { method: "POST", body: JSON.stringify(body) }),
  proposerAtelier: (projectId: string, body: { intention: string; niveauId?: string | null }) => request<AtelierProposition & { documentsARecalculer: { kind: string; label: string }[] }>(`/projects/${projectId}/atelier/assistant/propositions`, { method: "POST", body: JSON.stringify(body) }),
  getAtelierPropositions: (projectId: string) => request<{ propositions: AtelierProposition[]; fournisseur: string | null; regles: string }>(`/projects/${projectId}/atelier/assistant/propositions`),
  accepterAtelierProposition: (projectId: string, id: string, body: { requestId: string; baseRevision: number }) => request<{ revision: number }>(`/projects/${projectId}/atelier/assistant/propositions/${encodeURIComponent(id)}/accepter`, { method: "POST", body: JSON.stringify(body) }),
  refuserAtelierProposition: (projectId: string, id: string) => request<{ statut: string }>(`/projects/${projectId}/atelier/assistant/propositions/${encodeURIComponent(id)}/refuser`, { method: "POST", body: "{}" }),
  getAtelierProblemes: (projectId: string) => request<AtelierProblemesResponse>(`/projects/${projectId}/atelier/problemes`),
  /** IFC d'une seule Planche (lot 7) : fichier binaire, nom proposé par le serveur. */
  getPlancheIfc: async (projectId: string, plancheId: string): Promise<{ blob: Blob; nom: string }> => {
    const res = await fetch(`/projects/${projectId}/atelier/planches/${encodeURIComponent(plancheId)}/export.ifc`, { credentials: "include" });
    if (!res.ok) throw new ApiError(res.status, `http_${res.status}`, res.status === 404 ? "Planche introuvable" : null, null);
    const dispo = res.headers.get("content-disposition") ?? "";
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(dispo);
    return { blob: await res.blob(), nom: m ? decodeURIComponent(m[1]!) : "planche.ifc" };
  },
  /** STEP AP214 d'un solide exact (P2-1), posé comme dans le modèle, produit par le noyau exact du serveur. */
  getSolideExactStep: async (projectId: string, objetId: string): Promise<{ blob: Blob; nom: string }> => {
    const res = await fetch(`/projects/${projectId}/atelier/solides-exacts/${encodeURIComponent(objetId)}/export.step`, { credentials: "include" });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new ApiError(res.status, `http_${res.status}`, res.status === 404 ? "Solide exact introuvable" : body?.message ?? null, body);
    }
    const dispo = res.headers.get("content-disposition") ?? "";
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(dispo);
    return { blob: await res.blob(), nom: m ? decodeURIComponent(m[1]!) : "solide.step" };
  },
  /** Import d'un fichier STEP (P2-1) : un solide exact sur le niveau, calculé par le serveur. */
  importStep: async (projectId: string, niveauId: string, fichier: File): Promise<{ source: string; revision: number; nonReprises: number }> => {
    const res = await fetch(`/projects/${projectId}/atelier/import-step?niveauId=${encodeURIComponent(niveauId)}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(fichier.name) }, body: await fichier.arrayBuffer() });
    const corps = (await res.json().catch(() => null)) as { source?: string; revision?: number; nonReprises?: number; message?: string; details?: { message: string }[]; conflits?: { motif: string }[] } | null;
    if (!res.ok) throw new ApiError(res.status, `http_${res.status}`, corps?.message ?? corps?.details?.[0]?.message ?? corps?.conflits?.[0]?.motif ?? null, null);
    return { source: corps?.source ?? fichier.name, revision: corps?.revision ?? 0, nonReprises: corps?.nonReprises ?? 0 };
  },
  postAtelierCommands: (projectId: string, enveloppe: AtelierEnveloppe) =>
    request<AtelierCommandsResponse>(`/projects/${projectId}/atelier/commands`, { method: "POST", body: JSON.stringify(enveloppe) }, 0),
  postAtelierEssai: (projectId: string, enveloppe: AtelierEnveloppe) =>
    request<AtelierEssaiResponse>(`/projects/${projectId}/atelier/commands/essai`, { method: "POST", body: JSON.stringify(enveloppe) }),
  postAtelierAnnuler: (projectId: string, body: { requestId: string; baseRevision: number; journalId?: string }) =>
    request<AtelierCommandsResponse>(`/projects/${projectId}/atelier/commands/annuler`, { method: "POST", body: JSON.stringify(body) }),
  postAtelierRetablir: (projectId: string, body: { requestId: string; baseRevision: number; journalId?: string }) =>
    request<AtelierCommandsResponse>(`/projects/${projectId}/atelier/commands/retablir`, { method: "POST", body: JSON.stringify(body) }),
};

// Types du service de commandes (le modèle lui-même est typé par @parcours/atelier-model).
export interface AtelierEnveloppe {
  requestId: string;
  baseRevision: number;
  contract: "atelier-commands/1" | "atelier-commands/2" | "atelier-commands/3";
  label: string;
  commands: { type: string; params: Record<string, unknown>; cibles?: string[] }[];
}
export interface AtelierModelResponse {
  revision: number;
  nativeId: string;
  modele: import("@parcours/atelier-model").ModeleAtelier;
}
export interface AtelierJournalEntry {
  id: string;
  kind: "commande" | "annulation" | "retablissement";
  requestId: string;
  label: string;
  baseRevision: number;
  resultRevision: number;
  commands: unknown[];
  effets: import("@parcours/atelier-model").Effets;
  inverse: import("@parcours/atelier-model").Commande;
  inverseOf: string | null;
  authorId: string;
  createdAt: string;
}
export interface AtelierJournalResponse {
  revision: number;
  entrees: AtelierJournalEntry[];
}
export interface AtelierCommandsResponse {
  revision: number;
  journalId: string;
  applique: { type: string; objetIds: string[] }[];
  effets: import("@parcours/atelier-model").Effets;
  problemes: import("@parcours/atelier-model").Probleme[];
  referencesAReparer: string[];
  rejouee?: boolean;
}
export interface AtelierEssaiResponse {
  ok: boolean;
  revision: number;
  effets: import("@parcours/atelier-model").Effets;
  parCommande: import("@parcours/atelier-model").Effets[];
  problemes: import("@parcours/atelier-model").Probleme[];
  referencesAReparer: string[];
}
export type AtelierScript = import("@parcours/atelier-model").ScriptAtelier & { origine: "integre" | "projet" };
export type AtelierGraphe = import("@parcours/atelier-model").GrapheGeneration & { origine: "integre" | "projet" };
export interface AtelierProposition {
  id: string;
  intention: string;
  generateur: string;
  regle: string | null;
  explication: string;
  commandes: { type: string; params: Record<string, unknown> }[];
  hypotheses: { texte: string; motif: string }[];
  iterations: { numero: number; commandes: number; resultat: "valide" | "refuse"; erreur: string | null }[];
  effets: import("@parcours/atelier-model").Effets | null;
  statut: "proposee" | "echouee" | "incomprise" | "acceptee" | "refusee";
  depuisCache: boolean;
  revisionBase: number;
  revisionResultat: number | null;
  createdAt: string;
}
export interface RepriseDemande {
  source: { projectId: string; versionId?: string };
  options: { familles: ("architecture" | "espaces" | "dessin" | "documents" | "definitions")[]; bibliotheque?: string; niveaux?: string[]; site?: boolean; hypotheses?: boolean; sources?: boolean; structure?: boolean; homonymes?: "reutiliser" | "renommer"; zone?: { min: { x: number; y: number }; max: { x: number; y: number } } };
}
export interface AtelierVersion {
  id: string;
  nom: string;
  description: string;
  revision: number;
  empreinte: string;
  auteur?: string | null;
  createdAt: string;
}
export interface AtelierVariantes {
  revision: number;
  tronc: { id: string; name: string | null; accessible: boolean; nom: string; forkRevision: number; baseRevision: number; statut: string; fusionRevision: number | null; syncRevision?: number | null } | null;
  variantes: { id: string; name: string; nom: string; forkRevision: number; baseRevision: number; statut: string; fusionRevision: number | null; revision: number; modifications: number; createdAt: string }[];
}
/** Essai de mise à jour d'une variante depuis son tronc (D-136). */
export interface AtelierMiseAJourEssai {
  variante: { id: string; nom: string; revision: number; lotsPropres: number };
  tronc: { id: string; revision: number; depuis: "bifurcation" | "derniere-mise-a-jour" };
  lots: { label: string; revision: number }[];
  affectes: { crees: string[]; modifies: string[]; supprimes: string[] };
  conflits: { objetId: string; tronc: { label: string; revision: number }; variante: { label: string; revision: number } }[];
  rejeu: { ok: true } | { ok: false; lot: string; message: string };
}
export interface AtelierFusionEssai {
  variante: { id: string; nom: string; statut: string; forkRevision: number; revision: number };
  tronc: { id: string; revision: number; lotsDepuisBifurcation: number; depuis?: "bifurcation" | "derniere-fusion" }; dejaFusionnes?: number;
  lots: { label: string; revision: number }[];
  affectes: { crees: string[]; modifies: string[]; supprimes: string[] };
  conflits: { objetId: string; tronc: { label: string; revision: number }; variante: { label: string; revision: number } }[];
  rejeu: { ok: true } | { ok: false; lot: string; message: string };
}
export interface AtelierPublicationResume {
  id: string;
  nom: string;
  versionId: string;
  revision: number;
  empreinte: string;
  documents: number;
  auteur: string | null;
  createdAt: string;
}
export interface AtelierPublication {
  id: string;
  nom: string;
  versionId: string;
  revision: number;
  empreinte: string;
  catalogues: Record<string, string>;
  documents: { kind: string; label: string; fileName: string; volumeId: string; mime: string; size: number; inputHash: string }[];
  createdAt: string;
}
export interface AtelierVerrou {
  cle: string;
  motif: string;
  auteur: string;
  moi: boolean;
  expiresAt: string;
}
export interface AtelierProblemesResponse {
  revision: number;
  collisions?: import("@parcours/atelier-model").Collision[];
  references: import("@parcours/atelier-model").Reference[];
  problemes: import("@parcours/atelier-model").Probleme[];
  documentsPerimes: { kind: string; label: string }[];
  /** Contrôle croisé classe Fadi / classe IFC (D-111). */
  classesIfc?: import("@parcours/atelier-model").IncoherenceClasseIfc[];
  bilan: { reviewStale: boolean; reserves: number; reservesPrioritaires: number; ecartsAudit: number };
}

/** Référence externe (DA-05-11) telle que l'API la décrit : paramètres épinglés, état, traits dans le repère du projet. */
export interface ReferenceExterneEtat {
  id: string;
  nom: string;
  params: { nom: string; projetSourceId: string; publicationId: string; revisionSource: number; empreinteSource: string; niveauSourceId: string; niveauId: string; position: { x: number; y: number }; angle: { value: number; unit: string }; calqueId: string | null };
  etat: "a-jour" | "plus-recente" | "inaccessible" | "non-lisible";
  source: { nom: string } | null;
  derniere: { id: string; nom: string; revision: number; empreinte: string; createdAt: string } | null;
  representation: { traits: { a: { x: number; y: number }; b: { x: number; y: number }; coupe: boolean }[]; empreinte: string; niveauSourceNom: string | null } | null;
}


// --- Communication (COM, Issue #280, docs/workstreams/communication/PLAN.md) ------------------------------------------

export type ComMode = "contexte" | "groupe" | "direct";
export type ComAudience = "participants" | "equipe" | "projet";
export type ComRefType = "etape" | "document" | "fichier" | "studio-variante" | "observation-studio" | "message" | "demande" | "revision-atelier";
export interface ComRef { type: ComRefType; id: string }
/** Référence résolue pour vous : libellé seulement si l'élément vous est accessible (COM-D8). */
export interface ComRefResolue extends ComRef { label: string | null; accessible: boolean; statut?: string; lien?: Record<string, string> }
export interface ComConversation {
  id: string;
  mode: ComMode;
  title: string;
  audience: ComAudience;
  /** « Visible par : … », affiché avant l'envoi (COM-R1). */
  audienceLabel: string;
  context: { type: string; ref: string | null; revision: string | null; label: string | null; accessible: boolean; lien?: Record<string, string> } | null;
  steward: { id: string; email: string };
  destinataires: number;
  lastMessageAt: string;
  createdAt: string;
  nonLus: number;
  peut: { ecrire: boolean; gerer: boolean };
}
export interface ComMembre { id: string; email: string; role: ProjectRole }
export interface ComMessage {
  id: string;
  author: { id: string; email: string; aAcces: boolean };
  body: string | null;
  nature: "message" | "partage" | "action";
  replyToId: string | null;
  refs: ComRefResolue[];
  mentions: { id: string; email: string }[];
  ackRequired: boolean;
  urgent: boolean;
  capturedAt: string | null;
  createdAt: string;
  editedAt: string | null;
  withdrawn: boolean;
  versions: number;
  mine: boolean;
  partage: { depuis: string } | null;
  /** Photos jointes (lot COM-13) : servies par `comApi.urlPiece`, jamais à l'accès support. */
  pieces: ComPiece[];
  /** Épingle sur le plan d'une révision exacte (repère local, mètres). */
  epingle: (ComEpingle & { variante: string | null }) | null;
  /** Position déclarée par l'auteur (repère geographic, WGS84). */
  localisation: ComLocalisation | null;
  moi: { openedAt: string | null; acknowledgedAt: string | null };
  remise: { destinataires: number; ouverts: number; accuses: number; enAttente: string[] } | null;
}
export interface ComConversationDetail extends ComConversation {
  messages: ComMessage[];
  /** Messages plus anciens que la fenêtre renvoyée (les plus récents seulement sont lus). */
  anterieurs: number;
  participants: { id: string; email: string; addedAt: string; historyFrom: string | null; removedAt: string | null; aAcces: boolean }[];
  destinatairesListe: string[];
  journal: { id: number; action: string; acteur: string; at: string; detail: Record<string, unknown> }[];
}
export interface ComPiece { id: string; mime: string; width: number; height: number; size: number }
export interface ComEpingle { type: "studio-variante"; studyId: string; variantId: string; revisionId: string; point: { x: number; y: number }; repere: "local"; objetIds: string[] }
export interface ComLocalisation { repere: "geographic"; lat: number; lon: number; precisionM: number | null; source: "appareil"; captureeLe: string | null }
export interface ComPlan { studyId: string; variantId: string; revisionId: string; tete: boolean; variante: string; svg: string; objets: string[] }
export interface ComMessageInput {
  body: string;
  replyToId?: string | null;
  refs?: ComRef[];
  mentions?: string[];
  ackRequired?: boolean;
  urgent?: boolean;
  clientRequestId?: string;
  capturedAt?: string;
  pieces?: string[];
  epingle?: { studyId: string; variantId: string; revisionId: string; point: { x: number; y: number }; objetIds?: string[] };
  localisation?: { lat: number; lon: number; precisionM?: number | null; captureeLe?: string | null };
}
export interface ComApercuPartage { cible: { id: string; title: string; audienceLabel: string }; destinataires: string[]; contenu: { id: string; auteur: string; at: string; texte: string; photos: string[] }[]; empreinte: string }
export type ComActionInput =
  | { type: "demande"; responderId: string; audience: CommentAudience; echeance?: string | null; question?: string }
  | { type: "observation-studio"; studyId: string; variantId: string; responsableId: string; audience: CommentAudience; body?: string };
export interface ComApercuAction { type: string; audienceLabel: string; destinataires: string[]; contenu: string; empreinte: string }
export type DemandeStatut = "ouverte" | "repondue" | "close";
export interface Demande {
  id: string;
  question: string;
  refs: ComRefResolue[];
  requester: { id: string; email: string };
  responder: { id: string; email: string; aAcces: boolean };
  echeance: string | null;
  enRetard: boolean;
  statut: DemandeStatut;
  audience: CommentAudience;
  sourceMessageId: string | null;
  createdAt: string;
  updatedAt: string;
  peut: { repondre: boolean; cloturer: boolean; rouvrir: boolean; reattribuer: boolean };
  journal?: { id: number; action: string; acteur: string; body: string | null; de: string | null; vers: string | null; at: string }[];
}
export interface ElementBoite {
  id: string;
  kind: "message" | "mention" | "accuse" | "demande-a-repondre" | "demande-repondue";
  at: string;
  projectId: string;
  projectCode: string;
  conversationId: string | null;
  demandeId: string | null;
  titre: string;
  texte: string;
  urgent: boolean;
  enRetard: boolean;
}
export interface ResponsabilitesPersonne {
  userId: string;
  email: string;
  aAcces: boolean;
  role: ProjectRole | null;
  demandesARepondre: { id: string; question: string; enRetard: boolean }[];
  demandesOuvertes: { id: string; question: string; statut: string }[];
  conversationsAnimees: { id: string; title: string }[];
  accusesAttendus: { messageId: string; conversation: string }[];
}

export type FamilleActivite = "message" | "demande" | "observation" | "tache" | "decision" | "revue" | "diffusion";
export type FiltreActivite = "tout" | "a-traiter" | "questions-ouvertes" | "messages" | "demandes" | "observations" | "revues" | "decisions";
export interface EntreeActivite {
  id: string;
  famille: FamilleActivite;
  libelle: string;
  at: string;
  capturedAt: string | null;
  auteur: { id: string; email: string };
  titre: string;
  texte: string;
  lien: { conversationId?: string; demandeId?: string; studyId?: string; variantId?: string };
  aTraiter: boolean;
}
export interface RevueLiee {
  id: string; title: string; statut: "travail" | "soumis" | "approuve" | "refuse" | "diffuse" | "retire"; studyId: string; variantId: string; etude: string; variante: string; revisionId: string;
  preparePar: string; approuvePar: string | null; approuveLe: string | null; diffusePar: string | null; diffuseLe: string | null; majLe: string;
}

const comBase = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/com`;
const corpsJson = (body: unknown) => ({ body: JSON.stringify(body) });

export const comApi = {
  conversations: (projectId: string, contexte?: string) => request<{ conversations: ComConversation[]; membres: ComMembre[] }>(`${comBase(projectId)}/conversations${contexte ? `?contexte=${encodeURIComponent(contexte)}` : ""}`),
  creer: (projectId: string, input: { mode: ComMode; title?: string; audience?: ComAudience; participantIds?: string[]; context?: { type: string; ref?: string | null; revision?: string | null } }) =>
    request<ComConversation>(`${comBase(projectId)}/conversations`, { method: "POST", ...corpsJson(input) }),
  conversation: (projectId: string, id: string) => request<ComConversationDetail>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}`),
  lu: (projectId: string, id: string) => request<{ lu: string }>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/lu`, { method: "POST" }),
  audience: (projectId: string, id: string, audience: ComAudience) => request<ComConversation>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/audience`, { method: "PATCH", ...corpsJson({ audience }) }),
  ajouterParticipant: (projectId: string, id: string, userId: string, historique: "tout" | "depuis-ajout") => request<{ ok: true }>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/participants`, { method: "POST", ...corpsJson({ userId, historique }) }),
  retirerParticipant: (projectId: string, id: string, userId: string) => request<void>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/participants/${encodeURIComponent(userId)}`, { method: "DELETE" }),
  animateur: (projectId: string, id: string, userId: string) => request<{ ok: true }>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/animateur`, { method: "PUT", ...corpsJson({ userId }) }),
  envoyer: (projectId: string, id: string, input: ComMessageInput) => request<{ id: string; replayed: boolean; mentionsSansAcces: string[] }>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", ...corpsJson(input) }),
  modifier: (projectId: string, messageId: string, body: string) => request<{ ok: true }>(`${comBase(projectId)}/messages/${encodeURIComponent(messageId)}`, { method: "PATCH", ...corpsJson({ body }) }),
  retirer: (projectId: string, messageId: string) => request<void>(`${comBase(projectId)}/messages/${encodeURIComponent(messageId)}`, { method: "DELETE" }),
  versions: (projectId: string, messageId: string) => request<{ replacedAt: string; reason: "modification" | "retrait"; body: string | null }[]>(`${comBase(projectId)}/messages/${encodeURIComponent(messageId)}/versions`),
  accuser: (projectId: string, messageId: string) => request<{ acknowledgedAt: string }>(`${comBase(projectId)}/messages/${encodeURIComponent(messageId)}/accuse`, { method: "POST" }),
  apercuPartage: (projectId: string, id: string, input: { messageIds: string[]; cibleId: string; note?: string }) => request<ComApercuPartage>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/partages/apercu`, { method: "POST", ...corpsJson(input) }),
  partager: (projectId: string, id: string, input: { messageIds: string[]; cibleId: string; note?: string; empreinte: string }) => request<{ id: string; conversationId: string }>(`${comBase(projectId)}/conversations/${encodeURIComponent(id)}/partages`, { method: "POST", ...corpsJson(input) }),
  apercuAction: (projectId: string, messageId: string, input: ComActionInput) => request<ComApercuAction>(`${comBase(projectId)}/messages/${encodeURIComponent(messageId)}/actions/apercu`, { method: "POST", ...corpsJson(input) }),
  action: (projectId: string, messageId: string, input: ComActionInput & { empreinte: string }) => request<{ targetType: string; targetId: string; messageId?: string; replayed: boolean }>(`${comBase(projectId)}/messages/${encodeURIComponent(messageId)}/actions`, { method: "POST", ...corpsJson(input) }),
  responsabilites: (projectId: string) => request<ResponsabilitesPersonne[]>(`${comBase(projectId)}/responsabilites`),
  boite: () => request<{ items: ElementBoite[] }>("/com/boite"),
  /** Adresse d'une photo jointe (lue avec le cookie de session ; le serveur relit l'audience à chaque requête). */
  urlPiece: (projectId: string, pieceId: string) => `${comBase(projectId)}/pieces/${encodeURIComponent(pieceId)}`,
  /** Téléverse une photo déjà compressée ; `clientRequestId` rend le rejeu sans doublon. */
  televerserPiece: async (projectId: string, conversationId: string, blob: Blob, clientRequestId: string): Promise<ComPiece & { replayed: boolean }> => {
    let res: Response;
    try {
      res = await fetch(`${comBase(projectId)}/conversations/${encodeURIComponent(conversationId)}/pieces`, {
        method: "POST", credentials: "include", body: blob, headers: { "Content-Type": blob.type || "image/jpeg", "X-Client-Request-Id": clientRequestId },
      });
    } catch (err) {
      if (isNetworkError(err)) reachability.markUnreachable();
      throw err;
    }
    if (GATEWAY_STATUSES.has(res.status)) { reachability.markUnreachable(); throw new TypeError(`Serveur injoignable (${res.status})`); }
    reachability.markReachable();
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const o = (body && typeof body === "object" ? body : {}) as { error?: unknown; message?: unknown };
      throw new ApiError(res.status, typeof o.error === "string" ? o.error : `http_${res.status}`, typeof o.message === "string" ? o.message : null, body);
    }
    return body as ComPiece & { replayed: boolean };
  },
  plan: (projectId: string, studyId: string, variantId: string, revisionId?: string) =>
    request<ComPlan>(`${comBase(projectId)}/plan?${new URLSearchParams({ studyId, variantId, ...(revisionId ? { revisionId } : {}) }).toString()}`),
  activite: (projectId: string, f: { filtre?: FiltreActivite; auteur?: string; depuis?: string; etape?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => !!v) as [string, string][]).toString();
    return request<{ items: EntreeActivite[]; auteurs: { id: string; email: string }[] }>(`${comBase(projectId)}/activite${q ? `?${q}` : ""}`);
  },
  revues: (projectId: string) => request<RevueLiee[]>(`${comBase(projectId)}/revues`),
  demandes: (projectId: string, aRepondre = false) => request<Demande[]>(`/projects/${encodeURIComponent(projectId)}/collaboration/demandes${aRepondre ? "?a-repondre=1" : ""}`),
  demande: (projectId: string, id: string) => request<Demande>(`/projects/${encodeURIComponent(projectId)}/collaboration/demandes/${encodeURIComponent(id)}`),
  creerDemande: (projectId: string, input: { question: string; responderId: string; echeance?: string | null; audience?: CommentAudience; refs?: ComRef[]; clientRequestId?: string }) =>
    request<Demande>(`/projects/${encodeURIComponent(projectId)}/collaboration/demandes`, { method: "POST", ...corpsJson(input) }),
  transitionDemande: (projectId: string, id: string, input: { action: "repondre" | "cloturer" | "rouvrir" | "reattribuer"; body?: string; responderId?: string }) =>
    request<Demande>(`/projects/${encodeURIComponent(projectId)}/collaboration/demandes/${encodeURIComponent(id)}/transitions`, { method: "POST", ...corpsJson(input) }),
};

/** Résumé d'un site de projet (base dédiée `sites_*`, 27 novembre 2026). */
/** Retour possible sur la dernière ouverture d'un site : par qui, quand, et ce qui a changé depuis à l'étape 01. */
export interface RetourSite { ouvertLe: string; ouvertPar: string | null; parMoi: boolean; modifiees: readonly string[]; permis: boolean; etat: string }
export interface RetourSiteFait { site: SiteProjetResume | null; parcelId: string | null; parcelleChangee: boolean }
export interface OuvertureSite {
  site: SiteProjetResume;
  parcelle: "ajoutee" | "identique" | "absente";
  /** Fichier de « Mes parcelles » à montrer ; `null` quand la parcelle du projet n'a pas changé. */
  parcelId: string | null;
}
export interface SiteProjetResume {
  id: string;
  nom: string;
  nature: string | null;
  lieu: string;
  revision: number;
  modifieLe: string;
}
