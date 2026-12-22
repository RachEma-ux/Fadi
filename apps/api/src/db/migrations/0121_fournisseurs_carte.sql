-- T11-1 : fournisseurs de fonds de carte administrés par la plateforme, et leurs secrets scellés au serveur.
-- Ajout seul (expand) : deux tables neuves, aucune table existante touchée ; l'ancien code les ignore (retour arrière
-- sans action). Les secrets sont scellés par l'application (`secret-box` v2, AES-256-GCM, clé `FADI_ENCRYPTION_KEY` hors
-- base) : la base ne voit jamais une valeur en clair.

CREATE TABLE fournisseurs_carte (
  id text NOT NULL CONSTRAINT fournisseurs_carte_pkey PRIMARY KEY
    CONSTRAINT fournisseurs_carte_id_ck CHECK (id ~ '^[a-z][a-z0-9-]{1,39}$'),
  nom text NOT NULL CONSTRAINT fournisseurs_carte_nom_ck CHECK (char_length(nom) BETWEEN 2 AND 60),
  type text NOT NULL CONSTRAINT fournisseurs_carte_type_ck CHECK (type IN ('maptiler', 'xyz')),
  -- `relais` : tuiles servies par le serveur, aucune clé au navigateur ; `cle-derivee` : clé restreinte rendue au
  -- navigateur (lot T11-4). Arbitrage du 21.12.2026 : pas d'accord de relais avec MapTiler.
  mode text NOT NULL CONSTRAINT fournisseurs_carte_mode_ck CHECK (mode IN ('relais', 'cle-derivee')),
  actif boolean NOT NULL,
  styles jsonb NOT NULL CONSTRAINT fournisseurs_carte_styles_ck CHECK (jsonb_typeof(styles) = 'array' AND jsonb_array_length(styles) BETWEEN 1 AND 10),
  attribution text NOT NULL CONSTRAINT fournisseurs_carte_attribution_ck CHECK (char_length(attribution) BETWEEN 3 AND 200),
  zoom_max integer CONSTRAINT fournisseurs_carte_zoom_max_ck CHECK (zoom_max BETWEEN 1 AND 24),
  conditions jsonb NOT NULL CONSTRAINT fournisseurs_carte_conditions_ck CHECK (jsonb_typeof(conditions) = 'object'),
  revision integer NOT NULL CONSTRAINT fournisseurs_carte_revision_ck CHECK (revision >= 1),
  cree_par text CONSTRAINT fournisseurs_carte_cree_par_fk REFERENCES users (id) ON DELETE SET NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_par text CONSTRAINT fournisseurs_carte_modifie_par_fk REFERENCES users (id) ON DELETE SET NULL,
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fournisseurs_carte_maptiler_ck CHECK (type <> 'maptiler' OR mode = 'cle-derivee'),
  -- Relais : booléen JSON vrai (jamais une chaîne convertie) et référence des conditions non blanche, comme l'API
  -- (revue de A, P3). `IS TRUE` : une propriété absente (résultat SQL inconnu) est refusée, jamais admise.
  CONSTRAINT fournisseurs_carte_relais_ck CHECK ((mode <> 'relais' OR (conditions->'relaisAutorise' = 'true'::jsonb
    AND jsonb_typeof(conditions->'reference') = 'string' AND (conditions->>'reference') ~ '[^[:space:]]')) IS TRUE)
);

CREATE TABLE fournisseurs_carte_secrets (
  fournisseur_id text NOT NULL CONSTRAINT fournisseurs_carte_secrets_fournisseur_fk REFERENCES fournisseurs_carte (id) ON DELETE CASCADE,
  -- `cle-api` : clé serveur (relais), jamais remise au navigateur ; `jeton-navigateur` : clé restreinte du mode
  -- `cle-derivee`, seule remise au navigateur, posée avec la confirmation de sa restriction d'origine (revue de A, P1).
  nature text NOT NULL CONSTRAINT fournisseurs_carte_secrets_nature_ck CHECK (nature IN ('cle-api', 'jeton-navigateur')),
  -- `v2.<kid>.<iv>.<tag>.<chiffré>`, données associées liées à la ligne : un chiffré recopié ailleurs ne s'ouvre pas.
  scelle text NOT NULL CONSTRAINT fournisseurs_carte_secrets_scelle_ck CHECK (scelle LIKE 'v2.%'),
  pose_par text CONSTRAINT fournisseurs_carte_secrets_pose_par_fk REFERENCES users (id) ON DELETE SET NULL,
  pose_le timestamptz NOT NULL DEFAULT now(),
  origine_confirmee boolean NOT NULL DEFAULT false,
  CONSTRAINT fournisseurs_carte_secrets_origine_ck CHECK (nature <> 'jeton-navigateur' OR origine_confirmee),
  CONSTRAINT fournisseurs_carte_secrets_pkey PRIMARY KEY (fournisseur_id, nature)
);

CREATE INDEX fournisseurs_carte_cree_par_idx ON fournisseurs_carte (cree_par);
CREATE INDEX fournisseurs_carte_modifie_par_idx ON fournisseurs_carte (modifie_par);
CREATE INDEX fournisseurs_carte_secrets_pose_par_idx ON fournisseurs_carte_secrets (pose_par);
