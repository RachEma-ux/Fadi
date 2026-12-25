-- CPT-328 / CPT-329 (D-GD-29) : tables de correspondance lues en base, plus aucune dans le code. Une ligne par
-- correspondance d'un domaine de la liste fermée, chargée depuis un fichier sourcé du dossier des sources
-- (`correspondances/*.csv`), archivé tel quel dans `geodata_fichiers` (le chemin et l'empreinte le citent).
-- `tableau` est obligatoire ('' = aucun tableau) : l'unicité (domaine, cle, tableau) ne laisse aucun doublon.
-- `source` : celle du fichier d'origine, ou « choix de Fadi » pour une correspondance arrêtée par Fadi.
-- Aucune donnée ici : le chargement se fait à l'import des sources (geodata-reference --archiver), au démarrage.
-- Retour arrière : l'ancien code ne lit pas cette table.
CREATE TABLE geodata_correspondances (
  id bigint GENERATED ALWAYS AS IDENTITY,
  domaine text NOT NULL,
  cle text NOT NULL,
  tableau text NOT NULL,
  valeur text NOT NULL,
  libelle text NOT NULL,
  unite text NOT NULL,
  ordre integer NOT NULL,
  source text NOT NULL,
  fichier_chemin text NOT NULL,
  empreinte_fichier text NOT NULL,
  charge_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_correspondances_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_correspondances_domaine_ck CHECK (domaine IN
    ('feenway.type_bien', 'feenway.transaction', 'feenway.niveau', 'feenway.unite', 'hcp.douars.colonne')),
  CONSTRAINT geodata_correspondances_cle_ck CHECK (length(cle) BETWEEN 1 AND 200),
  CONSTRAINT geodata_correspondances_source_ck CHECK (length(source) BETWEEN 1 AND 300),
  CONSTRAINT geodata_correspondances_ordre_ck CHECK (ordre >= 0),
  CONSTRAINT geodata_correspondances_empreinte_ck CHECK (empreinte_fichier ~ '^[0-9a-f]{64}$'),
  CONSTRAINT geodata_correspondances_uq UNIQUE (domaine, cle, tableau),
  CONSTRAINT geodata_correspondances_fichier_fk FOREIGN KEY (fichier_chemin) REFERENCES geodata_fichiers(chemin)
);

CREATE INDEX geodata_correspondances_fichier_chemin_idx ON geodata_correspondances(fichier_chemin);
