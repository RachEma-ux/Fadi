-- ECO-L08b (Studio 06) : publications figées des études économiques.
-- Une ligne par publication : rapport composé par le serveur depuis une révision de l'étude (contrat
-- studio06.rapport-economique/1, domain-model), empreinte SHA-256 de son contenu canonique calculée par le serveur,
-- clés d'entrée des scénarios retenus. Une publication est immuable ; une étude modifiée donne une nouvelle révision
-- et, si l'auteur le demande, une nouvelle publication (ECO-A18). Rien n'y est présenté comme validé : l'examen et la
-- diffusion restent « non examiné » et « non diffusé ». La transmission au Parcours (K5) n'est pas portée ici.
CREATE TABLE studio06_publications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  etude_id bigint NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  requete_id uuid NOT NULL,
  empreinte text NOT NULL CHECK (empreinte ~ '^[a-f0-9]{64}$'),
  scenarios text[] NOT NULL CHECK (cardinality(scenarios) > 0),
  cles jsonb NOT NULL CHECK (jsonb_typeof(cles) = 'array' AND jsonb_array_length(cles) = cardinality(scenarios)),
  rapport jsonb NOT NULL CHECK (
    jsonb_typeof(rapport) = 'object'
    AND rapport->>'format' = 'studio06.rapport-economique/1'
    AND rapport->>'etudeRevision' = revision::text
    AND rapport->'statuts'->>'examen' = 'non-examine'
    AND rapport->'statuts'->>'diffusion' = 'non-diffuse'
  ),
  publie_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (etude_id, requete_id),
  FOREIGN KEY (etude_id, revision) REFERENCES studio06_etudes_versions(etude_id, revision) ON DELETE CASCADE
);

CREATE INDEX studio06_publications_etude_idx ON studio06_publications(etude_id, id);

-- Immuable : seule la suppression en cascade de l'étude (compte supprimé) l'efface, comme ses révisions (0103).
CREATE FUNCTION studio06_garder_publication() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM studio06_etudes WHERE id = OLD.etude_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio06_publication_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio06_publication_gardee
  BEFORE UPDATE OR DELETE ON studio06_publications
  FOR EACH ROW EXECUTE FUNCTION studio06_garder_publication();
