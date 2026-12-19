-- ASP-L02 : données d'études autonomes, sans projet ni registre GeoData parallèle.
CREATE TABLE studio05_etudes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  creation_id uuid NOT NULL,
  archivee boolean NOT NULL DEFAULT false,
  UNIQUE (utilisateur_id, creation_id)
);

CREATE INDEX studio05_etudes_utilisateur_idx ON studio05_etudes(utilisateur_id, id);

CREATE TABLE studio05_etudes_versions (
  etude_id bigint NOT NULL REFERENCES studio05_etudes(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  requete_id uuid NOT NULL,
  configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  enregistre_le timestamptz NOT NULL DEFAULT now(),
  nombre_sources integer NOT NULL CHECK (nombre_sources >= 0),
  PRIMARY KEY (etude_id, revision),
  UNIQUE (etude_id, requete_id)
);

-- La FK différée garantit la paire, même si une version privée est supprimée
-- pendant la même purge de compte que les études qui y renvoient. L'index unique
-- (id, empreinte) de geodata_versions qu'elle exige est posé sans verrou par 0052.

-- Une association à la version du registre canonique, sans copie de la source.
CREATE TABLE studio05_etudes_sources (
  etude_id bigint NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  version_id text NOT NULL,
  empreinte text NOT NULL,
  PRIMARY KEY (etude_id, revision, version_id),
  UNIQUE (etude_id, revision, position),
  CONSTRAINT studio05_source_version_empreinte_fkey FOREIGN KEY (version_id, empreinte)
    REFERENCES geodata_versions(id, empreinte) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (etude_id, revision) REFERENCES studio05_etudes_versions(etude_id, revision) ON DELETE CASCADE
);

CREATE INDEX studio05_etudes_sources_version_idx ON studio05_etudes_sources(version_id);

-- Contrôles indépendants des GRANT réappliqués à la restauration.
-- La suppression du compte cascade vers l'étude, ses versions et leurs liens.
CREATE FUNCTION studio05_garder_etude() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.utilisateur_id IS DISTINCT FROM OLD.utilisateur_id THEN
      RAISE EXCEPTION 'studio05_proprietaire_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.utilisateur_id) THEN
    RAISE EXCEPTION 'studio05_etude_a_archiver' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER studio05_etude_gardee
  BEFORE UPDATE OF utilisateur_id OR DELETE ON studio05_etudes
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_etude();

CREATE FUNCTION studio05_garder_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM studio05_etudes WHERE id = OLD.etude_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio05_version_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_version_gardee
  BEFORE UPDATE OR DELETE ON studio05_etudes_versions
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_version();

-- Les positions sont uniques dans l'intervalle 1..nombre_sources. Une fois
-- toutes occupées au COMMIT, aucun lien ne peut être ajouté à la révision.
CREATE FUNCTION studio05_verifier_scellement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM studio05_etudes_versions WHERE etude_id = NEW.etude_id AND revision = NEW.revision
  ) THEN
    RETURN NULL;
  END IF;
  IF NEW.nombre_sources <> (
    SELECT count(*) FROM studio05_etudes_sources WHERE etude_id = NEW.etude_id AND revision = NEW.revision
  ) THEN
    RAISE EXCEPTION 'studio05_version_non_scellee' USING ERRCODE = '23514';
  END IF;
  IF jsonb_typeof(NEW.configuration->'references') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'studio05_declaration_invalide' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.configuration->'references') AS declaration(ref)
    WHERE NOT EXISTS (
      SELECT 1 FROM studio05_etudes_sources s
      WHERE s.etude_id = NEW.etude_id AND s.revision = NEW.revision
        AND s.version_id = declaration.ref->>'id' AND s.empreinte = declaration.ref->>'empreinte'
    )
  ) THEN
    RAISE EXCEPTION 'studio05_source_declaree_absente' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER studio05_version_scellee
  AFTER INSERT ON studio05_etudes_versions DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION studio05_verifier_scellement();

CREATE FUNCTION studio05_garder_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  nombre_attendu integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'studio05_source_immuable' USING ERRCODE = '23514';
  ELSIF TG_OP = 'DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM studio05_etudes_versions WHERE etude_id = OLD.etude_id AND revision = OLD.revision
    ) THEN
      RAISE EXCEPTION 'studio05_source_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  SELECT nombre_sources INTO nombre_attendu FROM studio05_etudes_versions
  WHERE etude_id = NEW.etude_id AND revision = NEW.revision;
  IF NOT FOUND OR NEW.position > nombre_attendu THEN
    RAISE EXCEPTION 'studio05_source_ajout_interdit' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER studio05_source_gardee
  BEFORE INSERT OR UPDATE OR DELETE ON studio05_etudes_sources
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_source();
