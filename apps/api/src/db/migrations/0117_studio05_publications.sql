-- ASP-L14b (Studio 05) : publication figée d'une révision d'étude de site rattachée à un projet.
--
-- Le rapport (`studio05.rapport-site/1`) est composé par le serveur depuis la révision scellée et enregistré avec
-- l'empreinte SHA-256 de son contenu canonique. Une publication ne change jamais (déclencheur) : une révision
-- postérieure de l'étude donne une nouvelle publication. Elle part seulement avec son étude (purge d'un projet
-- supprimé, compte effacé). Le projet de la publication est celui de l'étude au moment de la publication ; le
-- rattachement étant immuable (0116), les deux ne divergent jamais, et le déclencheur d'insertion le vérifie.
CREATE TABLE studio05_publications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  etude_id bigint NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  projet_id text NOT NULL,
  requete_id uuid NOT NULL,
  empreinte text NOT NULL CHECK (empreinte ~ '^[a-f0-9]{64}$'),
  rapport jsonb NOT NULL CHECK (
    jsonb_typeof(rapport) = 'object'
    AND rapport->>'format' = 'studio05.rapport-site/1'
    AND rapport->>'etude' = etude_id::text
    AND rapport->>'etudeRevision' = revision::text
    AND rapport->>'projet' = projet_id
    AND rapport->'statuts'->>'examen' = 'non-examine'
    AND rapport->'statuts'->>'diffusion' = 'non-diffuse'
  ),
  publie_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (etude_id, requete_id),
  FOREIGN KEY (etude_id, revision) REFERENCES studio05_etudes_versions(etude_id, revision) ON DELETE CASCADE
);

CREATE INDEX studio05_publications_etude_idx ON studio05_publications(etude_id, id);

CREATE FUNCTION studio05_garder_publication() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM studio05_etudes WHERE id = OLD.etude_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio05_publication_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_publication_gardee
  BEFORE UPDATE OR DELETE ON studio05_publications
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_publication();

CREATE FUNCTION studio05_verifier_publication() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM studio05_etudes WHERE id = NEW.etude_id AND projet_id = NEW.projet_id) THEN
    RAISE EXCEPTION 'studio05_publication_hors_projet' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio05_publication_verifiee
  BEFORE INSERT ON studio05_publications
  FOR EACH ROW EXECUTE FUNCTION studio05_verifier_publication();
