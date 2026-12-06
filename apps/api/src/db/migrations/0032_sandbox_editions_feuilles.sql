-- C2 D6. Index PDF émis immuable (numéro 0032 arbitré par le coordinateur).
CREATE TABLE sandbox_feuille_editions (
  ordre bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proprietaire_id text NOT NULL,
  planche_id text NOT NULL,
  feuille_id text NOT NULL,
  indice text NOT NULL CHECK (char_length(indice) BETWEEN 1 AND 10),
  tentative text NOT NULL,
  version_planche integer NOT NULL,
  organisation_id text REFERENCES organizations(id) ON DELETE CASCADE,
  jeton text NOT NULL UNIQUE,
  jeton_courant text NOT NULL,
  nom text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  instantane jsonb NOT NULL,
  pdf bytea NOT NULL CHECK (octet_length(pdf) BETWEEN 1 AND 5242880),
  cree_le timestamptz NOT NULL DEFAULT now(),
  revoque_le timestamptz,
  FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches (proprietaire_id, id) ON DELETE CASCADE,
  UNIQUE (proprietaire_id, planche_id, feuille_id, indice),
  UNIQUE (proprietaire_id, planche_id, feuille_id, tentative)
);
CREATE INDEX sandbox_feuille_editions_courant_idx ON sandbox_feuille_editions (jeton_courant, ordre DESC);

CREATE TABLE sandbox_feuille_visas (
  edition_ordre bigint NOT NULL REFERENCES sandbox_feuille_editions (ordre) ON DELETE CASCADE,
  auteur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('vise', 'a-revoir')),
  note text NOT NULL CHECK (char_length(note) <= 1000),
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_ordre, auteur_id)
);

-- Les droits ne sont jamais copiés dans un reçu : lecture et visa les recontrôlent sur la même requête.
CREATE VIEW sandbox_feuille_editions_lecteurs AS
  SELECT e.ordre, e.proprietaire_id AS lecteur
    FROM sandbox_feuille_editions e
  UNION ALL
  SELECT e.ordre, p.user_id AS lecteur
    FROM sandbox_feuille_editions e
    JOIN organizations o ON o.id = e.organisation_id AND o.status = 'active'
    JOIN organization_memberships m ON m.organization_id = o.id AND m.status = 'active'
    JOIN people p ON p.id = m.person_id AND p.user_id <> e.proprietaire_id
    WHERE EXISTS (
      SELECT 1 FROM organization_memberships mp JOIN people pp ON pp.id = mp.person_id
      WHERE mp.organization_id = o.id AND mp.status = 'active' AND pp.user_id = e.proprietaire_id
    );

-- Index émis immuable, quel que soit le rôle : ni PDF, ni empreinte, ni visa réécrits. Seul le retrait (`revoque_le`)
-- se pose, une fois. Le retrait de la Planche ou de l'organisation reste une cascade SQL (profondeur de déclencheur > 1).
-- Déclencheurs plutôt que REVOKE : init.sql (gelé) rétablit les droits de fadi_app après une restauration (D-7) ;
-- les déclencheurs, eux, sont repris par la sauvegarde (même principe que catalogue_versions_no_update, 0011).
CREATE OR REPLACE FUNCTION sandbox_feuille_editions_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'feuille_edition_immuable : une édition émise ne se supprime pas (édition %)', OLD.ordre;
  END IF;
  IF (NEW.revoque_le IS NOT DISTINCT FROM OLD.revoque_le OR (OLD.revoque_le IS NULL AND NEW.revoque_le IS NOT NULL))
     AND (to_jsonb(NEW) - 'revoque_le') = (to_jsonb(OLD) - 'revoque_le') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'feuille_edition_immuable : seule la révocation se pose, une fois (édition %)', OLD.ordre;
END;
$$;
CREATE OR REPLACE TRIGGER sandbox_feuille_editions_immuable BEFORE UPDATE OR DELETE ON sandbox_feuille_editions
  FOR EACH ROW EXECUTE FUNCTION sandbox_feuille_editions_immuable();

CREATE OR REPLACE FUNCTION sandbox_feuille_visas_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'feuille_visa_immuable : un visa ne se modifie ni ne se supprime (édition %)', OLD.edition_ordre;
END;
$$;
CREATE OR REPLACE TRIGGER sandbox_feuille_visas_immuable BEFORE UPDATE OR DELETE ON sandbox_feuille_visas
  FOR EACH ROW EXECUTE FUNCTION sandbox_feuille_visas_immuable();
