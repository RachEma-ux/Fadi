/**
 * Suppression d'un projet : sort de chaque table effacée avec lui.
 *
 * Toute table qui suit `projects`, `studio05_etudes` ou `studio06_etudes` par une clé en cascade est déclarée ici, avec le
 * chemin qui mène de sa ligne au projet et les colonnes qui disent qui l'a écrite :
 *  - `auteurs` : auteur obligatoire ; toute valeur autre que le propriétaire, absente comprise, est le travail d'un autre ;
 *  - `acteurs` : geste facultatif (validation, clôture…) ; une valeur absente veut dire « pas encore fait » ;
 *  - `cites`   : compte nommé sans avoir écrit la ligne (destinataire, responsable désigné, accès accordé) ;
 *  - `raison`  : pourquoi une table ne porte aucun auteur. Un éditeur du projet a pu écrire ces lignes : c'est la règle
 *    « un autre éditeur » de `projet-suppression.ts` qui les protège, pas une supposition sur leur auteur.
 *
 * Une table ou une colonne de compte absente de ce registre rend le contrôle illisible, et la suppression est refusée.
 * `projet-suppression-tables.test.ts` la nomme avant la fusion.
 */
export interface SortTable {
  /** Table parente, colonne de la ligne, colonne du parent ; "" : la colonne porte l'identifiant du projet. */
  par: readonly (readonly [parent: string, colonne: string, cle: string])[];
  auteurs?: readonly string[];
  acteurs?: readonly string[];
  cites?: readonly string[];
  raison?: string;
  /** Colonne datée qui doit être remplie, ou vide, pour que la ligne compte comme un travail. */
  remplie?: string;
  vide?: string;
}

const projet = (colonne = "project_id") => [["", colonne, ""]] as const;
const sous = (parent: string, colonne: string, cle = "id") => [[parent, colonne, cle]] as const;

const SANS_AUTEUR = "contenu du projet, sans auteur enregistré";
const SUIT = "suit la ligne qui la porte, dont l'auteur est contrôlé";

export const SORTS: Readonly<Record<string, SortTable>> = {
  // --- Parcours, programme, pièces ---
  project_steps: { par: projet(), raison: SANS_AUTEUR },
  project_plans: { par: projet(), acteurs: ["updated_by"] },
  project_plan_baselines: { par: projet(), acteurs: ["created_by"] },
  programme_repartitions: { par: projet(), raison: SANS_AUTEUR },
  programme_cases: { par: projet(), raison: SANS_AUTEUR },
  parcels: { par: projet(), raison: SANS_AUTEUR },
  step_files: { par: projet(), raison: SANS_AUTEUR },
  drawing_exports: { par: projet(), auteurs: ["created_by"] },
  produced_documents: { par: projet(), raison: SANS_AUTEUR },
  project_comments: { par: projet(), auteurs: ["author_id"] },
  portfolio_projet_versions: { par: projet("dossier_id"), raison: SANS_AUTEUR },

  // --- Atelier ---
  atelier_niveaux: { par: projet(), raison: SANS_AUTEUR },
  atelier_objets: { par: projet(), raison: SANS_AUTEUR },
  atelier_relations: { par: projet(), raison: SANS_AUTEUR },
  atelier_definitions: { par: projet(), raison: SANS_AUTEUR },
  atelier_calques: { par: projet(), raison: SANS_AUTEUR },
  atelier_groupes: { par: projet(), raison: SANS_AUTEUR },
  atelier_references: { par: projet(), raison: SANS_AUTEUR },
  atelier_problemes: { par: projet(), raison: SANS_AUTEUR },
  atelier_site: { par: projet(), raison: SANS_AUTEUR },
  atelier_outbox: { par: projet(), raison: SANS_AUTEUR },
  atelier_commands: { par: projet(), auteurs: ["author_id"] },
  atelier_versions: { par: projet(), auteurs: ["author_id"] },
  // La ligne lie une variante, qui est un projet, à son tronc : elle part aussi avec le tronc.
  atelier_variants: { par: [["", "project_id", ""], ["", "parent_id", ""]], auteurs: ["author_id"] },
  atelier_publications: { par: projet(), auteurs: ["author_id"] },
  atelier_locks: { par: projet(), auteurs: ["author_id"] },
  atelier_lock_events: { par: projet(), auteurs: ["author_id"] },
  atelier_scripts: { par: projet(), auteurs: ["author_id"] },
  atelier_propositions: { par: projet(), auteurs: ["author_id"] },

  // --- Studio 01 à 04 ---
  studio_studies: { par: projet(), raison: SANS_AUTEUR },
  studio_variants: { par: sous("studio_studies", "study_id"), raison: SANS_AUTEUR },
  studio_revisions: { par: sous("studio_variants", "variant_id"), auteurs: ["author_id"] },
  studio_revision_events: { par: projet(), auteurs: ["author_id"] },
  studio_comments: { par: sous("studio_variants", "variant_id"), auteurs: ["author_id"] },
  studio_observations: { par: sous("studio_variants", "variant_id"), auteurs: ["created_by"], cites: ["responsable_id"] },
  studio_observation_events: { par: sous("studio_observations", "observation_id", "comment_id"), auteurs: ["actor_id"], cites: ["responsable_id"] },
  studio_observation_links: { par: sous("studio_variants", "variant_id"), auteurs: ["created_by"] },
  studio_observation_tasks: { par: sous("studio_observations", "observation_id", "comment_id"), auteurs: ["created_by"], cites: ["assignee_id"] },
  studio_observation_task_events: { par: sous("studio_observation_tasks", "task_id"), auteurs: ["actor_id"], cites: ["assignee_id"] },
  studio_observation_decisions: { par: sous("studio_observations", "observation_id", "comment_id"), auteurs: ["actor_id"] },
  studio_observation_reconciliations: { par: sous("studio_variants", "variant_id"), auteurs: ["actor_id"] },
  studio_study_steps: { par: sous("studio_studies", "study_id"), auteurs: ["created_by"] },
  studio_study_contexts: { par: projet(), auteurs: ["validated_by"] },
  studio_publications: { par: projet(), auteurs: ["created_by"], acteurs: ["approved_by", "diffused_by", "replaced_by"] },
  studio_publication_events: { par: sous("studio_publications", "publication_id"), auteurs: ["author_id"] },
  studio_requirement_sets: { par: sous("studio_studies", "study_id"), auteurs: ["author_id"] },
  studio_requirement_checks: { par: sous("studio_studies", "study_id"), auteurs: ["author_id"] },
  studio_quantity_adjustments: { par: sous("studio_studies", "study_id"), auteurs: ["author_id"] },
  studio_sheets: { par: sous("studio_studies", "study_id"), auteurs: ["created_by"] },
  studio_dossiers: { par: sous("studio_studies", "study_id"), auteurs: ["created_by"] },
  studio_section_views: { par: sous("studio_studies", "study_id"), auteurs: ["created_by"] },
  studio_illustrations: { par: sous("studio_studies", "study_id"), auteurs: ["created_by"] },
  studio_external_models: { par: sous("studio_studies", "study_id"), auteurs: ["created_by"], acteurs: ["decided_by"] },
  studio_external_model_events: { par: sous("studio_external_models", "model_id"), auteurs: ["actor_id"] },
  studio_approval_delegations: { par: projet(), auteurs: ["delegator_id"], acteurs: ["revoked_by"], cites: ["delegate_id"] },
  studio_approval_delegation_events: { par: sous("studio_approval_delegations", "delegation_id"), auteurs: ["actor_id"] },
  studio_agent_tokens: { par: projet(), cites: ["user_id"], raison: "clé d'accès, sans contenu ; ce que l'agent a proposé est contrôlé à part" },
  studio_agent_proposals: { par: projet(), auteurs: ["user_id"] },
  studio_agent_events: { par: projet(), auteurs: ["actor_id"] },
  studio_jobs: { par: projet(), auteurs: ["created_by"] },
  studio_migrations: { par: projet(), auteurs: ["created_by"], acteurs: ["agreed_by"] },
  studio_document_migrations: { par: sous("studio_migrations", "migration_id"), raison: SUIT },
  studio_bascules: { par: projet(), auteurs: ["updated_by"] },

  // --- Accès et participants ---
  project_support_grants: { par: projet(), cites: ["admin_id", "granted_by", "revoked_by"], raison: "accès de lecture, sans contenu" },
  "auth.invitations": { par: projet(), cites: ["invited_by", "accepted_user_id"], raison: "accès proposé, sans contenu" },
  project_participations: { par: projet(), cites: ["created_by"], raison: "accès et rôle ; l'éditeur est contrôlé à part" },
  project_role_assignments: { par: sous("project_participations", "participation_id"), cites: ["granted_by"], raison: "rôle accordé ; l'éditeur est contrôlé à part" },
  organization_template_applications: { par: projet(), acteurs: ["applied_by"] },
  organization_mandates: { par: projet(), acteurs: ["proposed_by"] },

  // --- Revue externe ---
  review_packages: { par: projet(), auteurs: ["created_by"], acteurs: ["shared_by", "closed_by"], cites: ["coordinator_id", "corrections_owner_id"] },
  review_assignments: { par: sous("review_packages", "package_id"), auteurs: ["created_by"], acteurs: ["revoked_by"], cites: ["user_id"] },
  review_findings: { par: sous("review_packages", "package_id"), raison: SUIT },
  review_package_notes: { par: sous("review_packages", "package_id"), auteurs: ["author_id"] },

  // --- Échanges ---
  com_conversations: { par: projet(), auteurs: ["created_by"], cites: ["steward_id"] },
  com_participants: { par: sous("com_conversations", "conversation_id"), cites: ["user_id", "added_by"], raison: "qui suit la conversation, sans contenu" },
  com_messages: { par: sous("com_conversations", "conversation_id"), auteurs: ["author_id"] },
  com_message_versions: { par: sous("com_messages", "message_id"), raison: SUIT },
  com_receipts: { par: sous("com_messages", "message_id"), auteurs: ["user_id"] },
  com_reads: { par: sous("com_conversations", "conversation_id"), cites: ["user_id"], raison: "date de lecture, sans contenu" },
  com_events: { par: sous("com_conversations", "conversation_id"), auteurs: ["actor_id"] },
  com_pieces: { par: projet(), auteurs: ["author_id"] },
  com_links: { par: projet(), auteurs: ["created_by"] },
  collab_demandes: { par: projet(), auteurs: ["requester_id"], cites: ["responder_id"] },
  collab_demande_events: { par: sous("collab_demandes", "demande_id"), auteurs: ["actor_id"], cites: ["from_user", "to_user"] },

  // --- Réunions et sessions de dessin ---
  rt_sessions: { par: projet(), auteurs: ["created_by"], cites: ["host_id", "presenter_id"] },
  rt_session_events: { par: sous("rt_sessions", "session_id"), cites: ["actor_id", "target_id"], raison: "présence à une réunion, sans contenu" },
  rt_annotations: { par: projet(), raison: SUIT },
  sandbox_sessions_dessin: { par: projet("projet_id"), auteurs: ["hote_id"] },
  sandbox_sessions_dessin_participants: { par: sous("sandbox_sessions_dessin", "session_id"), cites: ["user_id"], raison: "présence à une session, sans contenu" },
  sandbox_sessions_dessin_operations: { par: sous("sandbox_sessions_dessin", "session_id"), auteurs: ["auteur_id"] },
  sandbox_sessions_dessin_reservations: { par: sous("sandbox_sessions_dessin", "session_id"), cites: ["auteur_id"], raison: "réservation passagère, sans contenu" },

  // --- Chiffrage et assistant de la Planche ---
  sandbox_chiffrage_bordereaux: { par: projet("projet_id"), raison: SANS_AUTEUR },
  sandbox_chiffrage_prix: { par: sous("sandbox_chiffrage_bordereaux", "revision", "revision"), raison: SANS_AUTEUR },
  sandbox_chiffrage_estimatifs: { par: projet("projet_id"), auteurs: ["auteur_id"] },
  sandbox_chiffrage_affectations: { par: sous("sandbox_chiffrage_estimatifs", "estimatif_id"), raison: SUIT },
  sandbox_assistant_projets: { par: projet("projet_id"), raison: SANS_AUTEUR },
  sandbox_assistant_consentements: { par: projet("projet_id"), cites: ["proprietaire_id"], raison: "réglage personnel, sans contenu" },

  // --- Contenus rattachés : seul le lien part. Un lien que son auteur n'a pas montré, ou que le propriétaire a retiré, ne bloque pas. ---
  projets_contenus: { par: projet("projet_id"), auteurs: ["auteur_id"], remplie: "montre_le", vide: "detache_le" },

  // --- Studio 05 et 06 : études rattachées ---
  studio05_etudes: { par: projet("projet_id"), auteurs: ["utilisateur_id"] },
  studio05_etudes_versions: { par: sous("studio05_etudes", "etude_id"), raison: SUIT },
  studio05_etudes_sources: { par: sous("studio05_etudes", "etude_id"), raison: SUIT },
  studio05_publications: { par: sous("studio05_etudes", "etude_id"), raison: SUIT },
  studio05_decisions_k5: { par: sous("studio05_publications", "publication_id"), auteurs: ["demandeur_id"], acteurs: ["decide_par"] },
  studio05_resultats: { par: sous("studio05_etudes", "etude_id"), raison: SUIT },
  studio05_representations: { par: sous("studio05_resultats", "resultat_id"), raison: SUIT },
  // `auteur_source` est vidé quand le compte est anonymisé : vide, il désigne donc quelqu'un d'autre.
  studio05_scenarios: { par: sous("studio05_etudes", "etude_id"), auteurs: ["auteur_source"] },
  studio05_contours: { par: sous("studio05_etudes", "etude_id"), raison: SUIT },
  studio06_etudes: { par: projet("projet_id"), auteurs: ["utilisateur_id"] },
  studio06_etudes_versions: { par: sous("studio06_etudes", "etude_id"), raison: SUIT },
  studio06_etudes_sources: { par: sous("studio06_etudes", "etude_id"), raison: SUIT },
  studio06_publications: { par: sous("studio06_etudes", "etude_id"), raison: SUIT },
  studio06_decisions_k5: { par: sous("studio06_publications", "publication_id"), auteurs: ["demandeur_id"], acteurs: ["decide_par"] },
};

/** Tables dont la suppression entraîne les autres : le projet, puis les études rattachées, effacées par leur purge. */
export const RACINES = ["projects", "studio05_etudes", "studio06_etudes"] as const;

/** Tables qui citent un projet sans clé : elles lui survivent, ou suivent une table déclarée ci-dessus. */
export const CITENT_SANS_CLE: Readonly<Record<string, string>> = {
  "admin.atelier_mesures_verrou": "mesure technique, sans contenu ; gardée",
  "public.sandbox_chiffrage_estimatifs": "suit le bordereau",
  "public.sandbox_emissions": "feuille émise à une organisation ; gardée",
  "public.studio_access_events": "journal des accès ; gardé jusqu'à sa durée",
  "public.studio05_decisions_k5": "suit la publication",
  "public.studio05_etudes": "effacée par la purge des études rattachées",
  "public.studio05_publications": "suit l'étude",
  "public.studio06_decisions_k5": "suit la publication",
  "public.studio06_etudes": "effacée par la purge des études rattachées",
};
