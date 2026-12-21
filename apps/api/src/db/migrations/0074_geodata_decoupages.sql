-- GDE-L02. Références immuables, séparées des lectures et exports V1.
CREATE TABLE geodata_decoupages (
  espace_id text NOT NULL REFERENCES geodata_espaces(id) ON DELETE CASCADE,
  auteur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^[0-9a-f]{64}$'),
  revision integer NOT NULL CHECK (revision > 0),
  reference jsonb NOT NULL,
  resultat jsonb NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espace_id, auteur_id, id, revision),
  CHECK ((reference->>'id' = id AND reference->>'version' = revision::text) IS TRUE)
);

CREATE FUNCTION geodata_decoupage_immuable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'Un découpage engagé ne peut pas être modifié';
END;
$$;
CREATE TRIGGER geodata_decoupages_no_update BEFORE UPDATE ON geodata_decoupages
  FOR EACH ROW EXECUTE FUNCTION geodata_decoupage_immuable();
