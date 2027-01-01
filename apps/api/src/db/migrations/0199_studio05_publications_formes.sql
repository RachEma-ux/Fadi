-- E90 (F8-018, Studio 05) : forme de la zone d'étude, montrée avec une publication au choix de son auteur.
-- Rangée à part du rapport figé, dont l'empreinte ne la contient pas. Le contour est en mètres depuis son propre
-- centre : ni longitude, ni latitude, ni identifiant de zone. Le retrait, posé une seule fois, efface le contour ;
-- seules les dates restent.
-- Retour arrière : la version précédente ignore cette table, le rapport figé est inchangé.
CREATE TABLE studio05_publications_formes (
  publication_id bigint PRIMARY KEY REFERENCES studio05_publications(id) ON DELETE CASCADE,
  contour jsonb,
  montree_le timestamptz NOT NULL DEFAULT now(),
  retiree_le timestamptz,
  CONSTRAINT studio05_publications_formes_retrait_ck CHECK ((contour IS NULL) = (retiree_le IS NOT NULL)),
  CONSTRAINT studio05_publications_formes_contour_ck CHECK (contour IS NULL OR jsonb_typeof(contour) = 'array')
);

CREATE FUNCTION studio05_garder_forme() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = OLD.publication_id) THEN
      RETURN OLD;
    END IF;
  ELSIF OLD.retiree_le IS NULL AND NEW.retiree_le IS NOT NULL AND NEW.contour IS NULL
    AND NEW.publication_id = OLD.publication_id AND NEW.montree_le = OLD.montree_le THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'studio05_forme_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_forme_garde
  BEFORE UPDATE OR DELETE ON studio05_publications_formes
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_forme();
