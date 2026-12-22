-- ASP-L16-1 : catalogues de sources du globe de Studio 05, une ligne figée par révision chargée. La table naît vide et aucune
-- donnée n'est livrée ici : le catalogue vient d'un fichier relu, archivé avec les autres fichiers GeoData.
-- Une étude garde la révision qu'elle a choisie, même après le chargement de la suivante : ni modification ni suppression
-- (déclencheur plutôt que REVOKE : init.sql, gelé, rétablit les droits de fadi_app après restauration).
-- Retour arrière : l'ancien code ne lit pas cette table.
CREATE TABLE studio05_catalogues (
  import_ordre bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  catalogue_id text NOT NULL CHECK (length(catalogue_id) BETWEEN 1 AND 200),
  revision text NOT NULL CHECK (length(revision) BETWEEN 1 AND 200),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  catalogue jsonb NOT NULL CHECK (jsonb_typeof(catalogue) = 'object'),
  importe_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (catalogue_id, revision)
);

CREATE FUNCTION studio05_garder_catalogue() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'studio05_catalogue_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_catalogue_garde
  BEFORE UPDATE OR DELETE ON studio05_catalogues
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_catalogue();
