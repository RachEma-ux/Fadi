-- ECO-L01 (Studio 06) : études économiques autonomes, par compte, sans projet fictif.
-- Le document suit le contrat studio06.etude-economique/1 (domain-model) ; chaque révision est immuable.
CREATE TABLE studio06_etudes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  creation_id uuid NOT NULL,
  archivee boolean NOT NULL DEFAULT false,
  UNIQUE (utilisateur_id, creation_id)
);

CREATE INDEX studio06_etudes_utilisateur_idx ON studio06_etudes(utilisateur_id, id);

CREATE TABLE studio06_etudes_versions (
  etude_id bigint NOT NULL REFERENCES studio06_etudes(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  requete_id uuid NOT NULL,
  document jsonb NOT NULL CHECK (
    jsonb_typeof(document) = 'object'
    AND document->>'format' = 'studio06.etude-economique/1'
    AND document->'rattachement'->>'type' = 'autonome'
  ),
  enregistre_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etude_id, revision),
  UNIQUE (etude_id, requete_id)
);

-- Contrôles indépendants des GRANT réappliqués à la restauration.
CREATE FUNCTION studio06_garder_etude() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.utilisateur_id IS DISTINCT FROM OLD.utilisateur_id THEN
      RAISE EXCEPTION 'studio06_proprietaire_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.utilisateur_id) THEN
    RAISE EXCEPTION 'studio06_etude_a_archiver' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER studio06_etude_gardee
  BEFORE UPDATE OF utilisateur_id OR DELETE ON studio06_etudes
  FOR EACH ROW EXECUTE FUNCTION studio06_garder_etude();

CREATE FUNCTION studio06_garder_version() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM studio06_etudes WHERE id = OLD.etude_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio06_version_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio06_version_gardee
  BEFORE UPDATE OR DELETE ON studio06_etudes_versions
  FOR EACH ROW EXECUTE FUNCTION studio06_garder_version();
