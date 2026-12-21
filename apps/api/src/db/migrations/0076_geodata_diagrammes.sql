-- GDE-b D3 (migration 0076) : instantanés privés. La publication ajoute une révision, elle ne modifie pas le brouillon.
CREATE TABLE geodata_diagrammes (
  espace_id text NOT NULL REFERENCES geodata_espaces(id) ON DELETE CASCADE,
  auteur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  zone_id text NOT NULL,
  nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  etat text NOT NULL CHECK (etat IN ('brouillon','publie')),
  definition jsonb NOT NULL,
  traces jsonb NOT NULL,
  feuille jsonb NULL CHECK (feuille IS NULL OR jsonb_typeof(feuille)='object'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espace_id,auteur_id,id,revision),
  CHECK ((definition->>'id'=id AND definition->>'revision'=revision::text
    AND definition->>'format'='geospatial-diagram/1'
    AND definition#>>'{demande,zone,zoneId}'=zone_id
    AND CASE WHEN jsonb_typeof(traces)='array' THEN jsonb_array_length(traces)=2 ELSE false END) IS TRUE)
);
CREATE INDEX geodata_diagrammes_liste ON geodata_diagrammes(espace_id,auteur_id,zone_id,cree_le DESC);
CREATE FUNCTION geodata_diagramme_immuable() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP='DELETE' AND pg_trigger_depth()>1 AND (
    NOT EXISTS (SELECT 1 FROM public.geodata_espaces WHERE id=OLD.espace_id)
    OR NOT EXISTS (SELECT 1 FROM public.users WHERE id=OLD.auteur_id)
  ) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Révision de diagramme immuable';
END;
$$;
CREATE TRIGGER geodata_diagrammes_immuables BEFORE UPDATE OR DELETE ON geodata_diagrammes
  FOR EACH ROW EXECUTE FUNCTION geodata_diagramme_immuable();
