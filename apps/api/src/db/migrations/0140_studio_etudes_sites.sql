-- Site d'une étude Studio du projet : référence GeoData reprise d'une étude d'Analyse de sites rattachée au même projet
-- (V02-S2). Une seule référence par étude, remplacée à la révision attendue. La référence ne renvoie qu'à des versions
-- GeoData (aucune valeur copiée) ; le serveur la revalide et contrôle ses sources comme Studio 05 à l'enregistrement.
-- L'origine (étude d'Analyse de sites et révision) est gardée pour la traçabilité, sans clé étrangère : l'étude
-- personnelle peut être archivée ou supprimée sans toucher au site repris par le projet.
-- Retour arrière applicatif : l'image précédente ignore cette table, qui peut rester en place sans migration descendante.

CREATE TABLE studio_etudes_sites (
  study_id text PRIMARY KEY,
  revision integer NOT NULL DEFAULT 1,
  reference jsonb NOT NULL,
  empreinte text NOT NULL,
  origine_etude_id bigint NOT NULL,
  origine_revision integer NOT NULL,
  reprise_par text,
  reprise_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT studio_etudes_sites_study_id_fk FOREIGN KEY (study_id) REFERENCES studio_studies (id) ON DELETE CASCADE,
  CONSTRAINT studio_etudes_sites_reprise_par_fk FOREIGN KEY (reprise_par) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT studio_etudes_sites_revision_ck CHECK (revision >= 1),
  CONSTRAINT studio_etudes_sites_origine_revision_ck CHECK (origine_revision >= 1),
  CONSTRAINT studio_etudes_sites_reference_ck CHECK (jsonb_typeof(reference) = 'object'),
  CONSTRAINT studio_etudes_sites_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$')
);

CREATE INDEX studio_etudes_sites_reprise_par_idx ON studio_etudes_sites (reprise_par);
