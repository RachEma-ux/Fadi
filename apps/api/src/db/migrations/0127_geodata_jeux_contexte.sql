-- T12 · Jeux de contexte de GeoData (préparés dans l'onglet Cartes, importés par Studio 05) et gabarits de
-- l'administrateur GeoData qui les préremplissent. Aucune donnée n'est écrite ici : gabarits et jeux sont créés par
-- l'API. Les nombres d'objets ne sont pas stockés : ils sont recomptés à chaque lecture. Les limites du serveur (côté et
-- nombre d'objets d'une lecture) vivent dans le modèle (`LIMITES_LECTURE_EMPRISE`) : aucune n'est recopiée ici.
-- Suppression de compte : comme les autres tables GeoData, un jeu suit son espace personnel (cascade) ; un gabarit
-- garde sa trace sans son auteur (SET NULL). Tables neuves : aucun verrou sur une table existante.
CREATE TABLE geodata_gabarits_contexte (
  id text NOT NULL,
  nom text NOT NULL,
  description text NOT NULL DEFAULT '',
  -- Critères désignant les couches par propriété exposée et géométrie, avec leur plafond : [{ propriete, geometrie, plafond }].
  couches jsonb NOT NULL,
  cote_defaut_m double precision NOT NULL,
  cote_max_m double precision NOT NULL,
  etat text NOT NULL DEFAULT 'actif',
  revision integer NOT NULL DEFAULT 1,
  cree_par text,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_gabarits_contexte_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_gabarits_contexte_cree_par_fk FOREIGN KEY (cree_par) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT geodata_gabarits_contexte_nom_longueur CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  CONSTRAINT geodata_gabarits_contexte_description_longueur CHECK (length(description) <= 2000),
  CONSTRAINT geodata_gabarits_contexte_couches_liste CHECK (jsonb_typeof(couches) = 'array' AND jsonb_array_length(couches) BETWEEN 1 AND 20),
  CONSTRAINT geodata_gabarits_contexte_cotes CHECK (cote_defaut_m > 0 AND cote_max_m >= cote_defaut_m),
  CONSTRAINT geodata_gabarits_contexte_etat CHECK (etat IN ('actif', 'archive')),
  CONSTRAINT geodata_gabarits_contexte_revision_positive CHECK (revision >= 1)
);

CREATE TABLE geodata_jeux_contexte (
  id text NOT NULL,
  espace_id text NOT NULL,
  proprietaire_id text NOT NULL,
  nom text NOT NULL,
  gabarit_id text,
  -- Centre du bornage en WGS 84 (repère géographique) ; carré centré de côté `cote_m`.
  centre geometry(Point, 4326) NOT NULL,
  origine_centre text NOT NULL,
  cote_m double precision NOT NULL,
  -- Jeu posé alors qu'un site privé était actif : son centre n'est rendu qu'au propriétaire.
  site_prive boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_jeux_contexte_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_jeux_contexte_espace_uniq UNIQUE (id, espace_id),
  CONSTRAINT geodata_jeux_contexte_espace_fk FOREIGN KEY (espace_id) REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  CONSTRAINT geodata_jeux_contexte_proprietaire_fk FOREIGN KEY (proprietaire_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT geodata_jeux_contexte_gabarit_fk FOREIGN KEY (gabarit_id) REFERENCES geodata_gabarits_contexte (id) ON DELETE RESTRICT,
  CONSTRAINT geodata_jeux_contexte_nom_longueur CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  CONSTRAINT geodata_jeux_contexte_origine CHECK (origine_centre IN ('site', 'vue')),
  CONSTRAINT geodata_jeux_contexte_cote_positive CHECK (cote_m > 0),
  CONSTRAINT geodata_jeux_contexte_revision_positive CHECK (revision >= 1)
);
CREATE INDEX geodata_jeux_contexte_espace_idx ON geodata_jeux_contexte (espace_id, modifie_le DESC);
CREATE INDEX geodata_jeux_contexte_gabarit_idx ON geodata_jeux_contexte (gabarit_id);

-- Couches d'un jeu, dans l'ordre. `couche_id` désigne une couche du catalogue, y compris une couche OpenStreetMap lue à
-- l'emprise (entrée virtuelle, sans ligne dans geodata_couches) : pas de clé étrangère, la lisibilité est contrôlée par
-- l'API à chaque lecture, avec la même réponse 404 que la lecture par emprise.
CREATE TABLE geodata_jeux_contexte_couches (
  jeu_id text NOT NULL,
  espace_id text NOT NULL,
  couche_id text NOT NULL,
  version_id text NOT NULL,
  plafond integer NOT NULL,
  -- Filtre par classe { propriete, valeurs } ; NULL = tous les objets.
  filtre jsonb,
  rang integer NOT NULL,
  CONSTRAINT geodata_jeux_contexte_couches_pkey PRIMARY KEY (jeu_id, couche_id),
  CONSTRAINT geodata_jeux_contexte_couches_jeu_fk FOREIGN KEY (jeu_id, espace_id) REFERENCES geodata_jeux_contexte (id, espace_id) ON DELETE CASCADE,
  CONSTRAINT geodata_jeux_contexte_couches_identifiants CHECK (couche_id ~ '^[A-Za-z0-9_.-]{1,64}$' AND version_id ~ '^[A-Za-z0-9_.-]{1,64}$'),
  CONSTRAINT geodata_jeux_contexte_couches_plafond_positif CHECK (plafond >= 1),
  CONSTRAINT geodata_jeux_contexte_couches_filtre_objet CHECK (filtre IS NULL OR jsonb_typeof(filtre) = 'object'),
  CONSTRAINT geodata_jeux_contexte_couches_rang_positif CHECK (rang >= 1)
);
