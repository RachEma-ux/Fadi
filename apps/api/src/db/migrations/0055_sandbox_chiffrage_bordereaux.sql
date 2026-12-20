-- F11.6a : 0055 provisoire ; numéro à attribuer par l'intégration.
-- Le couple (révision, nombre de lignes) borne les inserts ; la contrainte différée
-- impose la totalité des lignes uniques dès le premier COMMIT de la révision.
CREATE TABLE sandbox_chiffrage_bordereaux (
  revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  projet_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  date_source date NOT NULL,
  devise text NOT NULL CHECK (devise ~ '^[A-Z]{3}$'),
  csv_original bytea NOT NULL CHECK (octet_length(csv_original) BETWEEN 1 AND 1048576),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  nombre_lignes integer NOT NULL CHECK (nombre_lignes BETWEEN 1 AND 2000),
  importe_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (revision, nombre_lignes)
);
CREATE INDEX sandbox_chiffrage_bordereaux_projet_revision_idx
  ON sandbox_chiffrage_bordereaux (projet_id, revision DESC);

CREATE TABLE sandbox_chiffrage_prix (
  revision bigint NOT NULL,
  nombre_lignes integer NOT NULL,
  ordre integer NOT NULL CHECK (ordre BETWEEN 1 AND nombre_lignes),
  code text COLLATE "C" NOT NULL CHECK (char_length(code) BETWEEN 1 AND 120),
  libelle text NOT NULL CHECK (char_length(libelle) BETWEEN 1 AND 400),
  unite text NOT NULL CHECK (char_length(unite) BETWEEN 1 AND 40),
  -- Pas de précision implicite de type numeric(p,s) : aucune valeur n'est arrondie à l'insertion.
  prix_unitaire numeric NOT NULL CHECK (prix_unitaire >= 0 AND prix_unitaire < 'Infinity'::numeric),
  source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 500),
  PRIMARY KEY (revision, ordre),
  UNIQUE (revision, code),
  FOREIGN KEY (revision, nombre_lignes) REFERENCES sandbox_chiffrage_bordereaux (revision, nombre_lignes) ON DELETE CASCADE
);

CREATE FUNCTION sandbox_chiffrage_bordereau_complet() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM sandbox_chiffrage_bordereaux WHERE revision = NEW.revision)
     AND (SELECT count(*) FROM sandbox_chiffrage_prix WHERE revision = NEW.revision) <> NEW.nombre_lignes THEN
    RAISE EXCEPTION 'sandbox_chiffrage_bordereau_incomplet' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER sandbox_chiffrage_bordereau_complet
  AFTER INSERT ON sandbox_chiffrage_bordereaux DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION sandbox_chiffrage_bordereau_complet();

-- Ni mise à jour ni suppression isolée. Seule la suppression du projet via sa
-- cascade normale efface ses données ; aucun défaut d'archivage lors d'une réimportation.
CREATE FUNCTION sandbox_chiffrage_bordereau_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM projects WHERE id = OLD.projet_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'sandbox_chiffrage_bordereau_immuable' USING ERRCODE = '23514';
END;
$$;
CREATE FUNCTION sandbox_chiffrage_prix_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM sandbox_chiffrage_bordereaux WHERE revision = OLD.revision) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'sandbox_chiffrage_prix_immuable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER sandbox_chiffrage_bordereau_immuable BEFORE UPDATE OR DELETE ON sandbox_chiffrage_bordereaux
  FOR EACH ROW EXECUTE FUNCTION sandbox_chiffrage_bordereau_immuable();
CREATE TRIGGER sandbox_chiffrage_prix_immuable BEFORE UPDATE OR DELETE ON sandbox_chiffrage_prix
  FOR EACH ROW EXECUTE FUNCTION sandbox_chiffrage_prix_immuable();
