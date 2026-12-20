-- ECO-L02 (Studio 06) : sources d'une révision d'étude économique, scellées sur les versions du registre GeoData.
-- Une ligne par source déclarée dans le document (document->'sources', {id = version, revision = empreinte}) ;
-- le couple (version, empreinte) doit exister dans geodata_versions. Les droits d'usage ne sont pas copiés :
-- ils sont relus à chaque enregistrement (stockage) et à chaque ouverture (consultation).
CREATE TABLE studio06_etudes_sources (
  etude_id bigint NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  version_id text NOT NULL,
  empreinte text NOT NULL,
  PRIMARY KEY (etude_id, revision, version_id),
  UNIQUE (etude_id, revision, position),
  CONSTRAINT studio06_source_version_empreinte_fkey FOREIGN KEY (version_id, empreinte)
    REFERENCES geodata_versions(id, empreinte) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (etude_id, revision) REFERENCES studio06_etudes_versions(etude_id, revision) ON DELETE CASCADE
);

CREATE INDEX studio06_etudes_sources_version_idx ON studio06_etudes_sources(version_id);

-- Au COMMIT, chaque source du document a sa ligne, au même rang, et aucune autre ligne n'existe.
CREATE FUNCTION studio06_verifier_scellement() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  declarees jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM studio06_etudes_versions WHERE etude_id = NEW.etude_id AND revision = NEW.revision
  ) THEN
    RETURN NULL;
  END IF;
  declarees := NEW.document->'sources';
  IF jsonb_typeof(declarees) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'studio06_declaration_invalide' USING ERRCODE = '23514';
  END IF;
  IF jsonb_array_length(declarees) <> (
    SELECT count(*) FROM studio06_etudes_sources WHERE etude_id = NEW.etude_id AND revision = NEW.revision
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(declarees) WITH ORDINALITY AS declaration(ref, rang)
    WHERE NOT EXISTS (
      SELECT 1 FROM studio06_etudes_sources s
      WHERE s.etude_id = NEW.etude_id AND s.revision = NEW.revision AND s.position = declaration.rang
        AND s.version_id = declaration.ref->>'id' AND s.empreinte = declaration.ref->>'revision'
    )
  ) THEN
    RAISE EXCEPTION 'studio06_version_non_scellee' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER studio06_version_scellee
  AFTER INSERT ON studio06_etudes_versions DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION studio06_verifier_scellement();

-- Une ligne ne s'ajoute qu'à une révision existante, à un rang 1..n unique : une révision scellée (tous les rangs
-- occupés au COMMIT) ne peut plus en recevoir. Une ligne ne change jamais.
CREATE FUNCTION studio06_garder_source() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  nombre_attendu integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'studio06_source_immuable' USING ERRCODE = '23514';
  ELSIF TG_OP = 'DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM studio06_etudes_versions WHERE etude_id = OLD.etude_id AND revision = OLD.revision
    ) THEN
      RAISE EXCEPTION 'studio06_source_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  SELECT jsonb_array_length(document->'sources') INTO nombre_attendu FROM studio06_etudes_versions
  WHERE etude_id = NEW.etude_id AND revision = NEW.revision;
  IF NOT FOUND OR nombre_attendu IS NULL OR NEW.position > nombre_attendu THEN
    RAISE EXCEPTION 'studio06_source_ajout_interdit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio06_source_gardee
  BEFORE INSERT OR UPDATE OR DELETE ON studio06_etudes_sources
  FOR EACH ROW EXECUTE FUNCTION studio06_garder_source();
