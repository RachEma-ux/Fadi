-- P01 : versions privées du Portfolio. Numéro de migration à réserver lors de l'intégration.
-- Le stock est distinct des décisions d'approbation. Aucun artefact ou texte de conclusion n'y est copié.
CREATE TABLE portfolio_projet_versions (
  ordre bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dossier_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  parent integer,
  demande text NOT NULL CHECK (demande ~ '^[0-9a-f]{64}$'),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  sources jsonb NOT NULL CHECK (
    CASE WHEN jsonb_typeof(sources) = 'array' THEN jsonb_array_length(sources) BETWEEN 1 AND 60 ELSE false END
  ),
  cree_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_projet_versions_dossier_version_uq UNIQUE (dossier_id, version),
  CONSTRAINT portfolio_projet_versions_dossier_demande_uq UNIQUE (dossier_id, demande),
  CONSTRAINT portfolio_projet_versions_parent_ck CHECK (
    (version = 1 AND parent IS NULL) OR (version > 1 AND parent IS NOT NULL AND parent = version - 1)
  ),
  CONSTRAINT portfolio_projet_versions_parent_fk FOREIGN KEY (dossier_id, parent)
    REFERENCES portfolio_projet_versions (dossier_id, version)
);
CREATE INDEX portfolio_projet_versions_parent_idx ON portfolio_projet_versions (dossier_id, parent);

-- Même après restauration des droits de base (D-7, init.sql réappliqué), édition et suppression directe restent
-- refusées par déclencheur ; aucun REVOKE ici, il serait perdu à la restauration (modèle 0011).
-- La seule exception est la suppression par cascade du dossier.
CREATE FUNCTION portfolio_projet_versions_immuables() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM projects WHERE id = OLD.dossier_id
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'portfolio_version_immuable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER portfolio_projet_versions_immuables_no_update
  BEFORE UPDATE OR DELETE ON portfolio_projet_versions
  FOR EACH ROW EXECUTE FUNCTION portfolio_projet_versions_immuables();
