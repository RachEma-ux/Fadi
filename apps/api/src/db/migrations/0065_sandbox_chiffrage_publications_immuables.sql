-- F11.6c / D-GD-29 — l'instantané explicitement partagé et ses postes ne se réécrivent pas.
-- Le retrait volontaire (DELETE) et les cascades référentielles restent autorisés.
CREATE FUNCTION sandbox_chiffrage_publication_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'sandbox_chiffrage_publication_immuable : %', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER sandbox_chiffrage_estimatif_immuable
  BEFORE UPDATE ON sandbox_chiffrage_estimatifs
  FOR EACH ROW EXECUTE FUNCTION sandbox_chiffrage_publication_immuable();

CREATE TRIGGER sandbox_chiffrage_affectation_immuable
  BEFORE UPDATE ON sandbox_chiffrage_affectations
  FOR EACH ROW EXECUTE FUNCTION sandbox_chiffrage_publication_immuable();
