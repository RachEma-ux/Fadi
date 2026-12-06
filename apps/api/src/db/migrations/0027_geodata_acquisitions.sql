-- GeoData « Source universelle », lot SU-5 : acquisition contrôlée et stockage sélectif (P5).
-- Activation d'une source = décision d'un rôle GeoData habilité (responsable de publication), rattachée à une fiche
-- approuvée du dépôt (liste fermée) dont les droits sont relus ; le registre documentaire reste inchangé
-- (`geodata_registre_sources.autorisation_exploitation` vaut toujours false).
-- Plan d'acquisition : source, fiche approuvée, version visée, modalité, portée, usage, budget, durée de cache (hybride),
-- état et motifs ; exécutions (reprise idempotente, une seule active par plan) ; journal de provenance (qui, quand, quoi,
-- empreinte, adresse construite depuis la fiche approuvée seulement).
-- Aucune colonne ne reçoit d'adresse fournie à l'exécution : un plan ne porte qu'un nom de fiche.
-- Retour arrière : l'image précédente ignore ces tables (expand pur) ; rien à défaire.

CREATE TABLE IF NOT EXISTS geodata_acquisitions_activations (
  id text PRIMARY KEY,
  source_id text NOT NULL CONSTRAINT geodata_acquisitions_activations_source_fk REFERENCES geodata_registre_sources (id),
  cible_type text NOT NULL CONSTRAINT geodata_acquisitions_activations_cible_ck CHECK (cible_type IN ('terrain', 'fiche-qualifiee')),
  cible_fiche text NOT NULL CONSTRAINT geodata_acquisitions_activations_fiche_ck CHECK (cible_fiche ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  -- Référence de version : `<type>:<fiche>@<sha256 de la fiche relue>` ; une fiche modifiée bloque les plans.
  version_ref text NOT NULL,
  empreinte_fiche text NOT NULL CONSTRAINT geodata_acquisitions_activations_empreinte_ck CHECK (empreinte_fiche ~ '^[0-9a-f]{64}$'),
  -- Droits relus dans la fiche approuvée (jamais saisis) ; l'usage de Fadi est commercial.
  droits jsonb NOT NULL CONSTRAINT geodata_acquisitions_activations_droits_ck CHECK (jsonb_typeof(droits) = 'object' AND droits->>'commercial' = 'autorise'),
  couverture_preuve text NOT NULL CONSTRAINT geodata_acquisitions_activations_couverture_ck CHECK (length(btrim(couverture_preuve)) BETWEEN 3 AND 2000),
  qualite_preuve text CONSTRAINT geodata_acquisitions_activations_qualite_ck CHECK (qualite_preuve IS NULL OR length(btrim(qualite_preuve)) BETWEEN 3 AND 2000),
  motif text NOT NULL CONSTRAINT geodata_acquisitions_activations_motif_ck CHECK (length(btrim(motif)) BETWEEN 3 AND 2000),
  decide_par text CONSTRAINT geodata_acquisitions_activations_decide_fk REFERENCES users (id) ON DELETE SET NULL,
  decide_le timestamptz NOT NULL DEFAULT now(),
  revoque_par text CONSTRAINT geodata_acquisitions_activations_revoque_fk REFERENCES users (id) ON DELETE SET NULL,
  revoque_le timestamptz,
  motif_revocation text CONSTRAINT geodata_acquisitions_activations_motif_revocation_ck CHECK (motif_revocation IS NULL OR length(btrim(motif_revocation)) BETWEEN 3 AND 2000),
  CONSTRAINT geodata_acquisitions_activations_revocation_ck CHECK ((revoque_le IS NULL) = (motif_revocation IS NULL))
);
-- Une seule activation courante par source ; les révoquées restent (rien n'est effacé).
CREATE UNIQUE INDEX IF NOT EXISTS geodata_acquisitions_activations_courante_uq ON geodata_acquisitions_activations (source_id) WHERE revoque_le IS NULL;
CREATE INDEX IF NOT EXISTS geodata_acquisitions_activations_source_idx ON geodata_acquisitions_activations (source_id);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_activations_decide_idx ON geodata_acquisitions_activations (decide_par);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_activations_revoque_idx ON geodata_acquisitions_activations (revoque_par);

CREATE TABLE IF NOT EXISTS geodata_acquisitions_plans (
  id text PRIMARY KEY,
  source_id text NOT NULL CONSTRAINT geodata_acquisitions_plans_source_fk REFERENCES geodata_registre_sources (id),
  -- Activation sur laquelle la dernière évaluation s'est appuyée (null : aucune).
  activation_id text CONSTRAINT geodata_acquisitions_plans_activation_fk REFERENCES geodata_acquisitions_activations (id),
  -- Portée privée : espace du demandeur ; commune : null.
  espace_id text CONSTRAINT geodata_acquisitions_plans_espace_fk REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  cible_type text NOT NULL CONSTRAINT geodata_acquisitions_plans_cible_ck CHECK (cible_type IN ('terrain', 'fiche-qualifiee')),
  cible_fiche text NOT NULL CONSTRAINT geodata_acquisitions_plans_fiche_ck CHECK (cible_fiche ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  version_visee text,
  modalite text NOT NULL CONSTRAINT geodata_acquisitions_plans_modalite_ck CHECK (modalite IN ('permanent', 'distant', 'hybride')),
  a_la_demande boolean NOT NULL,
  portee text NOT NULL CONSTRAINT geodata_acquisitions_plans_portee_ck CHECK (portee IN ('commune', 'privee')),
  usage text NOT NULL CONSTRAINT geodata_acquisitions_plans_usage_ck CHECK (usage IN ('consultation', 'stockage', 'calcul', 'tuiles', 'commercial', 'partage', 'telechargement', 'export')),
  budget_octets bigint NOT NULL CONSTRAINT geodata_acquisitions_plans_octets_ck CHECK (budget_octets >= 0),
  budget_requetes integer NOT NULL CONSTRAINT geodata_acquisitions_plans_requetes_ck CHECK (budget_requetes >= 0),
  duree_cache_s integer CONSTRAINT geodata_acquisitions_plans_duree_ck CHECK (duree_cache_s IS NULL OR (modalite = 'hybride' AND duree_cache_s >= 0)),
  etat text NOT NULL DEFAULT 'brouillon' CONSTRAINT geodata_acquisitions_plans_etat_ck CHECK (etat IN ('brouillon', 'refuse', 'autorise', 'en-cours', 'termine', 'echoue', 'annule')),
  -- Motifs de la dernière évaluation (codes du modèle), tous rendus ; vide quand le plan est admissible.
  motifs text[] NOT NULL DEFAULT '{}',
  evalue_le timestamptz,
  cree_par text CONSTRAINT geodata_acquisitions_plans_cree_fk REFERENCES users (id) ON DELETE SET NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  autorise_par text CONSTRAINT geodata_acquisitions_plans_autorise_fk REFERENCES users (id) ON DELETE SET NULL,
  autorise_le timestamptz,
  annule_par text CONSTRAINT geodata_acquisitions_plans_annule_fk REFERENCES users (id) ON DELETE SET NULL,
  annule_le timestamptz,
  maj_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_acquisitions_plans_espace_ck CHECK ((portee = 'privee') = (espace_id IS NOT NULL)),
  CONSTRAINT geodata_acquisitions_plans_refus_ck CHECK (etat <> 'refuse' OR cardinality(motifs) > 0),
  CONSTRAINT geodata_acquisitions_plans_autorisation_ck CHECK (etat NOT IN ('autorise', 'en-cours', 'termine') OR autorise_le IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_source_idx ON geodata_acquisitions_plans (source_id, cree_le DESC);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_activation_idx ON geodata_acquisitions_plans (activation_id);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_espace_idx ON geodata_acquisitions_plans (espace_id);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_cree_idx ON geodata_acquisitions_plans (cree_par);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_autorise_idx ON geodata_acquisitions_plans (autorise_par);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_plans_annule_idx ON geodata_acquisitions_plans (annule_par);

-- Exécutions : une tentative par lancement ou reprise ; prise par le travailleur (FOR UPDATE SKIP LOCKED + bail).
CREATE TABLE IF NOT EXISTS geodata_acquisitions_executions (
  id text PRIMARY KEY,
  plan_id text NOT NULL CONSTRAINT geodata_acquisitions_executions_plan_fk REFERENCES geodata_acquisitions_plans (id),
  tentative integer NOT NULL CONSTRAINT geodata_acquisitions_executions_tentative_ck CHECK (tentative >= 1),
  etat text NOT NULL DEFAULT 'en-attente' CONSTRAINT geodata_acquisitions_executions_etat_ck CHECK (etat IN ('en-attente', 'en-cours', 'terminee', 'echouee', 'annulee')),
  lance_par text CONSTRAINT geodata_acquisitions_executions_lance_fk REFERENCES users (id) ON DELETE SET NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  demarre_le timestamptz,
  bail_expire_le timestamptz,
  -- Jeton de la prise en cours : seule l'instance qui le détient renouvelle le bail et consigne l'issue.
  bail_jeton text,
  termine_le timestamptz,
  stockage text CONSTRAINT geodata_acquisitions_executions_stockage_ck CHECK (stockage IS NULL OR stockage IN ('versions-publiees', 'cache-borne', 'aucune-copie')),
  octets bigint CONSTRAINT geodata_acquisitions_executions_octets_ck CHECK (octets IS NULL OR octets >= 0),
  requetes integer CONSTRAINT geodata_acquisitions_executions_requetes_ck CHECK (requetes IS NULL OR requetes >= 0),
  empreinte text CONSTRAINT geodata_acquisitions_executions_empreinte_ck CHECK (empreinte IS NULL OR empreinte ~ '^[0-9a-f]{64}$'),
  -- Ressource produite (version de terrain ou version GeoData préparée), jamais une adresse.
  ressource text,
  resultat jsonb NOT NULL DEFAULT '{}'::jsonb,
  erreur text,
  CONSTRAINT geodata_acquisitions_executions_tentative_uq UNIQUE (plan_id, tentative)
);
CREATE UNIQUE INDEX IF NOT EXISTS geodata_acquisitions_executions_active_uq ON geodata_acquisitions_executions (plan_id) WHERE etat IN ('en-attente', 'en-cours');
CREATE INDEX IF NOT EXISTS geodata_acquisitions_executions_file_idx ON geodata_acquisitions_executions (cree_le) WHERE etat IN ('en-attente', 'en-cours');
CREATE INDEX IF NOT EXISTS geodata_acquisitions_executions_lance_idx ON geodata_acquisitions_executions (lance_par);

-- Journal de provenance (ajout seul) : qui, quand, quoi, empreinte ; adresse seulement construite depuis une fiche approuvée.
CREATE TABLE IF NOT EXISTS geodata_acquisitions_provenance (
  id bigserial PRIMARY KEY,
  plan_id text NOT NULL CONSTRAINT geodata_acquisitions_provenance_plan_fk REFERENCES geodata_acquisitions_plans (id),
  execution_id text CONSTRAINT geodata_acquisitions_provenance_execution_fk REFERENCES geodata_acquisitions_executions (id),
  acteur_id text CONSTRAINT geodata_acquisitions_provenance_acteur_fk REFERENCES users (id) ON DELETE SET NULL,
  action text NOT NULL CONSTRAINT geodata_acquisitions_provenance_action_ck CHECK (action ~ '^[a-z][a-z.-]{2,60}$'),
  quand timestamptz NOT NULL DEFAULT now(),
  fiche text,
  adresse text,
  empreinte text CONSTRAINT geodata_acquisitions_provenance_empreinte_ck CHECK (empreinte IS NULL OR empreinte ~ '^[0-9a-f]{64}$'),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT geodata_acquisitions_provenance_adresse_ck CHECK (adresse IS NULL OR (fiche IS NOT NULL AND adresse ~ '^https://'))
);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_provenance_plan_idx ON geodata_acquisitions_provenance (plan_id, id);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_provenance_execution_idx ON geodata_acquisitions_provenance (execution_id);
CREATE INDEX IF NOT EXISTS geodata_acquisitions_provenance_acteur_idx ON geodata_acquisitions_provenance (acteur_id);
