-- F08.4 (Dot item 112) : catalogue bois et variantes, versions immuables, CSV d'origine archivé tel quel.
CREATE TABLE sandbox_catalogue_bois (
  id text NOT NULL CHECK (id ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  version integer NOT NULL CHECK (version BETWEEN 1 AND 1000000),
  contenu jsonb NOT NULL CHECK (jsonb_typeof(contenu) = 'object'),
  fichier_id text NOT NULL REFERENCES sandbox_bibliotheque_fichiers (id) ON DELETE RESTRICT,
  PRIMARY KEY (id, version)
);
CREATE TABLE sandbox_variantes_bois (
  id text NOT NULL CHECK (id ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  version integer NOT NULL CHECK (version BETWEEN 1 AND 1000000),
  contenu jsonb NOT NULL CHECK (jsonb_typeof(contenu) = 'object'),
  fichier_id text NOT NULL REFERENCES sandbox_bibliotheque_fichiers (id) ON DELETE RESTRICT,
  PRIMARY KEY (id, version)
);

-- Versions immuables : ni modification ni suppression (archive des fichiers livrés), modèle catalogue_versions_no_update.
CREATE OR REPLACE FUNCTION sandbox_bois_versions_no_update() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'catalogue_bois_version_immuable : une version ne se modifie ni ne se supprime (% v%)', OLD.id, OLD.version;
END;
$$;
CREATE OR REPLACE TRIGGER sandbox_catalogue_bois_no_update BEFORE UPDATE OR DELETE ON sandbox_catalogue_bois
  FOR EACH ROW EXECUTE FUNCTION sandbox_bois_versions_no_update();
CREATE OR REPLACE TRIGGER sandbox_variantes_bois_no_update BEFORE UPDATE OR DELETE ON sandbox_variantes_bois
  FOR EACH ROW EXECUTE FUNCTION sandbox_bois_versions_no_update();
-- Retour arrière : l'image précédente ignore ces tables (expand pur) ; rien à défaire.
