-- GDE-L02-R (migration 0075). Seules les cascades depuis les deux parents sont admises.
CREATE FUNCTION geodata_decoupage_garder_suppression() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF pg_trigger_depth() > 1 AND (
    NOT EXISTS (SELECT 1 FROM public.geodata_espaces WHERE id = OLD.espace_id)
    OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = OLD.auteur_id)
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Découpage immuable, suppression directe interdite';
END;
$$;

CREATE TRIGGER geodata_decoupages_no_delete BEFORE DELETE ON geodata_decoupages
  FOR EACH ROW EXECUTE FUNCTION geodata_decoupage_garder_suppression();
