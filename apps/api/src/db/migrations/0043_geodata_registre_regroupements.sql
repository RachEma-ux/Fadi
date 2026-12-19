-- Source V4.2 (SRC-0d) : chaque chargement constitue une génération documentaire du registre.
-- Les octets livrés sont archivés par empreinte. Les rangs, la provenance et l'état de la projection
-- sont des données lues en base, sans incidence sur les droits ni sur l'activation des références.
CREATE TABLE geodata_registre_regroupements_chargements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  registre_empreinte text NOT NULL REFERENCES geodata_registre_chargements (empreinte),
  fichier_registre text NOT NULL REFERENCES geodata_fichiers (chemin),
  fichier_natures text NOT NULL REFERENCES geodata_fichiers (chemin),
  fichier_metier text NOT NULL REFERENCES geodata_fichiers (chemin),
  fichier_referentiels text NOT NULL REFERENCES geodata_fichiers (chemin),
  statut_metier text NOT NULL,
  charge_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX geodata_registre_regroupements_registre_idx
  ON geodata_registre_regroupements_chargements (registre_empreinte, id DESC);

CREATE TABLE geodata_registre_natures (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^N[0-9]{2}$'),
  libelle text NOT NULL,
  qualification text NOT NULL,
  rang integer NOT NULL CHECK (rang >= 1),
  PRIMARY KEY (chargement_id, code),
  UNIQUE (chargement_id, rang)
);

CREATE TABLE geodata_registre_sources_natures (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  source_id text NOT NULL REFERENCES geodata_registre_sources (id),
  rang integer NOT NULL CHECK (rang >= 1),
  nature text,
  provenance text NOT NULL CHECK (btrim(provenance) <> ''),
  PRIMARY KEY (chargement_id, source_id, rang),
  UNIQUE (chargement_id, source_id, nature),
  FOREIGN KEY (chargement_id, nature) REFERENCES geodata_registre_natures (chargement_id, code),
  CHECK (rang = 1 OR nature IS NOT NULL)
);
CREATE INDEX geodata_registre_sources_natures_facette_idx
  ON geodata_registre_sources_natures (chargement_id, nature, rang);

CREATE TABLE geodata_registre_domaines_metier (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^M[0-9]{2}$'),
  nom text NOT NULL,
  rang integer NOT NULL CHECK (rang >= 1),
  PRIMARY KEY (chargement_id, code),
  UNIQUE (chargement_id, rang)
);

CREATE TABLE geodata_registre_projection_metier (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  sous_famille text NOT NULL REFERENCES geodata_registre_sous_familles (code),
  domaine text NOT NULL,
  regle text NOT NULL,
  etat text NOT NULL,
  PRIMARY KEY (chargement_id, sous_famille, domaine),
  FOREIGN KEY (chargement_id, domaine) REFERENCES geodata_registre_domaines_metier (chargement_id, code)
);
CREATE INDEX geodata_registre_projection_metier_domaine_idx
  ON geodata_registre_projection_metier (chargement_id, domaine, sous_famille);

CREATE TABLE geodata_registre_referentiels (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  nom text NOT NULL,
  referentiel text NOT NULL,
  rang integer NOT NULL CHECK (rang >= 1),
  PRIMARY KEY (chargement_id, nom),
  UNIQUE (chargement_id, rang)
);

CREATE TABLE geodata_registre_referentiels_sous_familles (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  nom text NOT NULL,
  sous_famille text NOT NULL REFERENCES geodata_registre_sous_familles (code),
  rang integer NOT NULL CHECK (rang >= 1),
  PRIMARY KEY (chargement_id, nom, sous_famille),
  UNIQUE (chargement_id, nom, rang),
  FOREIGN KEY (chargement_id, nom) REFERENCES geodata_registre_referentiels (chargement_id, nom)
);

CREATE TABLE geodata_registre_referentiels_pistes (
  chargement_id bigint NOT NULL REFERENCES geodata_registre_regroupements_chargements (id) ON DELETE CASCADE,
  nom text NOT NULL,
  source_id text NOT NULL REFERENCES geodata_registre_sources (id),
  libelle text NOT NULL,
  rang integer NOT NULL CHECK (rang >= 1),
  PRIMARY KEY (chargement_id, nom, source_id),
  UNIQUE (chargement_id, nom, rang),
  FOREIGN KEY (chargement_id, nom) REFERENCES geodata_registre_referentiels (chargement_id, nom)
);
