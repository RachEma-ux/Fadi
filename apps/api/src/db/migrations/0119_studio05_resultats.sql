-- ASP-L15a : résultats Studio 05 versionnés et relisibles.
-- Un résultat est une mesure recalculée par le serveur et figée. Il est rattaché à la révision
-- d'étude où il a été enregistré, sans copie de la zone ni de la couche : il désigne la révision
-- de zone et la version GeoData (id, empreinte) qui ont servi au calcul. Une nouvelle mesure crée
-- un nouveau résultat ; aucune ligne n'est modifiée.
-- Retour arrière : expand seul. L'ancien code ne lit pas ces tables.

CREATE TABLE studio05_resultats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etude_id bigint NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  requete_id uuid NOT NULL,
  methode text NOT NULL CHECK (methode = 'emprise-couche-sur-perimetre/1'),
  zone_id text NOT NULL,
  zone_revision integer NOT NULL CHECK (zone_revision > 0),
  couche_id text NOT NULL,
  version_id text NOT NULL,
  empreinte text NOT NULL,
  empreinte_entrees text NOT NULL CHECK (empreinte_entrees ~ '^[0-9a-f]{64}$'),
  resultat jsonb NOT NULL CHECK (
    jsonb_typeof(resultat) = 'object' AND resultat->>'format' = 'studio.analysis-result/1'
    AND resultat->>'empreinteEntrees' = empreinte_entrees
  ),
  enregistre_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT studio05_resultats_requete_uq UNIQUE (etude_id, requete_id),
  CONSTRAINT studio05_resultats_entrees_uq UNIQUE (etude_id, revision, empreinte_entrees),
  CONSTRAINT studio05_resultats_version_fk FOREIGN KEY (etude_id, revision)
    REFERENCES studio05_etudes_versions(etude_id, revision) ON DELETE CASCADE,
  -- Même motif que studio05_etudes_sources : l'index unique (id, empreinte) est posé par 0052.
  CONSTRAINT studio05_resultats_source_fk FOREIGN KEY (version_id, empreinte)
    REFERENCES geodata_versions(id, empreinte) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX studio05_resultats_version_idx ON studio05_resultats(version_id);

CREATE TABLE studio05_representations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resultat_id uuid NOT NULL REFERENCES studio05_resultats(id) ON DELETE CASCADE,
  representation jsonb NOT NULL CHECK (
    jsonb_typeof(representation) = 'object' AND representation->>'format' = 'studio.representation/1'
  ),
  enregistre_le timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX studio05_representations_resultat_idx ON studio05_representations(resultat_id);

-- Figés : ni modification ni suppression, sauf la cascade de purge du compte (étude déjà supprimée).
-- Déclencheurs plutôt que REVOKE : init.sql (gelé) rétablit les droits de fadi_app après restauration.
CREATE FUNCTION studio05_garder_resultat() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM studio05_etudes WHERE id = OLD.etude_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio05_resultat_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_resultat_garde
  BEFORE UPDATE OR DELETE ON studio05_resultats
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_resultat();

CREATE FUNCTION studio05_garder_representation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM studio05_resultats WHERE id = OLD.resultat_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio05_representation_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_representation_garde
  BEFORE UPDATE OR DELETE ON studio05_representations
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_representation();
