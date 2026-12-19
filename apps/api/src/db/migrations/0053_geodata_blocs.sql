-- D-GD-60 (SRC-3b) : identités stables et révisions métier, sans géométrie dupliquée.
-- Le retrait se lit dans l'état de la version associée. Les deux références
-- d'objet et de version restent valides après le retrait.
-- Retour arrière : l'image précédente ignore les tables et l'index additifs.
CREATE TABLE IF NOT EXISTS geodata_blocs (
  source_id text NOT NULL REFERENCES geodata_sources(id),
  code text NOT NULL CHECK (code !~ '^[[:space:]]*$'),
  CONSTRAINT geodata_blocs_source_ck CHECK (source_id !~ '^[[:space:]]*$'),
  CONSTRAINT geodata_blocs_pkey PRIMARY KEY (source_id, code)
);

CREATE TABLE IF NOT EXISTS geodata_blocs_revisions (
  source_id text NOT NULL,
  code text NOT NULL,
  version_id text NOT NULL,
  nom text NOT NULL CHECK (nom !~ '^[[:space:]]*$'),
  type text NOT NULL CHECK (type !~ '^[[:space:]]*$'),
  objet_couche_id text NOT NULL,
  objet_code text NOT NULL,
  quartier_couche_id text NOT NULL,
  quartier_code text NOT NULL,
  quartier_version_id text NOT NULL,
  provenance text NOT NULL CHECK (provenance !~ '^[[:space:]]*$'),
  precision text CHECK (precision !~ '^[[:space:]]*$'),
  CONSTRAINT geodata_blocs_revisions_pkey PRIMARY KEY (source_id, code, version_id),
  CONSTRAINT geodata_blocs_revisions_references_ck CHECK (
    version_id !~ '^[[:space:]]*$'
    AND objet_couche_id !~ '^[[:space:]]*$'
    AND objet_code !~ '^[[:space:]]*$'
    AND quartier_couche_id !~ '^[[:space:]]*$'
    AND quartier_code !~ '^[[:space:]]*$'
    AND quartier_version_id !~ '^[[:space:]]*$'
  ),
  CONSTRAINT geodata_blocs_revisions_parent_distinct_ck CHECK (
    (objet_couche_id, objet_code, version_id) <> (quartier_couche_id, quartier_code, quartier_version_id)
  ),
  CONSTRAINT geodata_blocs_revisions_identite_fk FOREIGN KEY (source_id, code)
    REFERENCES geodata_blocs (source_id, code),
  CONSTRAINT geodata_blocs_revisions_objet_fk FOREIGN KEY (objet_couche_id, objet_code)
    REFERENCES geodata_objets (couche_id, code),
  CONSTRAINT geodata_blocs_revisions_objet_version_fk FOREIGN KEY (objet_couche_id, version_id)
    REFERENCES geodata_couches (id, version_id),
  CONSTRAINT geodata_blocs_revisions_quartier_fk FOREIGN KEY (quartier_couche_id, quartier_code)
    REFERENCES geodata_objets (couche_id, code),
  CONSTRAINT geodata_blocs_revisions_quartier_version_fk FOREIGN KEY (quartier_couche_id, quartier_version_id)
    REFERENCES geodata_couches (id, version_id)
);

CREATE INDEX IF NOT EXISTS geodata_blocs_revisions_quartier_idx
  ON geodata_blocs_revisions (quartier_couche_id, quartier_code, quartier_version_id);

-- Le niveau et la preuve sont fournis par le découpage publié dans les données
-- immuables de l'objet. Le titre de la couche et la géométrie ne les déduisent pas.
CREATE OR REPLACE FUNCTION geodata_quartier_atteste(niveau text, proprietes jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT COALESCE(
    niveau = 'quartier'
      AND jsonb_typeof(proprietes -> 'preuve_decoupage') = 'string'
      AND (proprietes ->> 'preuve_decoupage') !~ '^[[:space:]]*$',
    false
  );
$$;

CREATE OR REPLACE FUNCTION geodata_bloc_identite_qualifiee() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM geodata_sources s
  JOIN geodata_versions v ON v.source_id = s.id
  WHERE s.id = NEW.source_id AND s.espace_id IS NULL AND v.espace_id IS NULL
    AND v.etat = 'publiee' AND v.qualification = 'qualifiee'
  ORDER BY v.id LIMIT 1 FOR SHARE OF s, v;
  IF NOT FOUND THEN RAISE EXCEPTION 'geodata_bloc_source_non_qualifiee'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER geodata_blocs_sources_qualifiees
  BEFORE INSERT ON geodata_blocs FOR EACH ROW EXECUTE FUNCTION geodata_bloc_identite_qualifiee();

CREATE OR REPLACE FUNCTION geodata_bloc_revision_qualifiee() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  parent_qualifie boolean;
BEGIN
  SELECT s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee'
    AND v.qualification = 'qualifiee' AND geodata_quartier_atteste(o.niveau, o.proprietes)
  INTO parent_qualifie
  FROM geodata_objets o
  JOIN geodata_couches c ON c.id = o.couche_id
  JOIN geodata_versions v ON v.id = c.version_id
  JOIN geodata_sources s ON s.id = v.source_id
  WHERE o.couche_id = NEW.quartier_couche_id AND o.code = NEW.quartier_code AND v.id = NEW.quartier_version_id
  FOR SHARE OF s, v, c, o;
  IF NOT FOUND THEN RAISE EXCEPTION 'geodata_bloc_quartier_parent_absent'; END IF;
  IF NOT parent_qualifie THEN RAISE EXCEPTION 'geodata_bloc_quartier_parent_non_qualifie'; END IF;

  PERFORM 1 FROM geodata_objets o
  JOIN geodata_couches c ON c.id = o.couche_id
  JOIN geodata_versions v ON v.id = c.version_id
  JOIN geodata_sources s ON s.id = v.source_id
  WHERE o.couche_id = NEW.objet_couche_id AND o.code = NEW.objet_code AND v.id = NEW.version_id
    AND v.source_id = NEW.source_id AND s.espace_id IS NULL AND v.espace_id IS NULL
    AND v.etat = 'publiee' AND v.qualification = 'qualifiee'
    AND ST_GeometryType(o.geom) IN ('ST_Polygon', 'ST_MultiPolygon') AND NOT ST_IsEmpty(o.geom)
  FOR SHARE OF s, v, c, o;
  IF NOT FOUND THEN RAISE EXCEPTION 'geodata_bloc_objet_non_qualifie'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER geodata_blocs_revisions_sources_qualifiees
  BEFORE INSERT ON geodata_blocs_revisions FOR EACH ROW EXECUTE FUNCTION geodata_bloc_revision_qualifiee();

CREATE OR REPLACE FUNCTION geodata_bloc_revision_immuable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'geodata_bloc_revision_immuable';
END;
$$;

CREATE OR REPLACE TRIGGER geodata_blocs_revisions_immuables
  BEFORE UPDATE OR DELETE ON geodata_blocs_revisions
  FOR EACH ROW EXECUTE FUNCTION geodata_bloc_revision_immuable();

CREATE OR REPLACE TRIGGER geodata_blocs_identites_immuables
  BEFORE UPDATE OR DELETE ON geodata_blocs
  FOR EACH ROW EXECUTE FUNCTION geodata_bloc_revision_immuable();
