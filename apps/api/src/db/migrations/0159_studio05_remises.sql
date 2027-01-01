-- Remises d'une publication Studio 05 à une Planche du compte (00) ou à un dessin du même projet (01), pour consultation.
-- Une remise ne copie rien : le nom, la question et la révision sont relus dans la publication figée, avec les droits
-- courants, à chaque lecture. Le dessin destinataire ne change pas. Une seule remise vivante par publication et par
-- destinataire ; l'auteur peut retirer celle d'un dessin du projet, une fois : le reçu reste, daté.
CREATE TABLE studio05_remises (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publication_id bigint NOT NULL REFERENCES studio05_publications(id) ON DELETE CASCADE,
  producteur text NOT NULL CHECK (producteur IN ('00', '01')),
  proprietaire_id text,
  planche_id text,
  variante_id text REFERENCES studio_variants(id) ON DELETE CASCADE,
  requete_id uuid NOT NULL,
  envoyee_le timestamptz NOT NULL DEFAULT now(),
  retiree_le timestamptz,
  FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches(proprietaire_id, id) ON DELETE CASCADE,
  CONSTRAINT studio05_remises_destination CHECK (CASE producteur
    WHEN '00' THEN proprietaire_id IS NOT NULL AND planche_id IS NOT NULL AND variante_id IS NULL AND retiree_le IS NULL
    ELSE proprietaire_id IS NULL AND planche_id IS NULL AND variante_id IS NOT NULL END),
  CONSTRAINT studio05_remises_requete UNIQUE (publication_id, requete_id)
);

CREATE UNIQUE INDEX studio05_remises_planche_uq ON studio05_remises(proprietaire_id, planche_id, publication_id) WHERE producteur = '00';
CREATE UNIQUE INDEX studio05_remises_variante_uq ON studio05_remises(variante_id, publication_id) WHERE producteur = '01' AND retiree_le IS NULL;
CREATE INDEX studio05_remises_variante_idx ON studio05_remises(variante_id) WHERE producteur = '01';

-- Un reçu est immuable, sauf son retrait, posé une seule fois. Il disparaît avec sa publication ou son destinataire.
CREATE FUNCTION studio05_garder_remise() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = OLD.publication_id)
      OR (OLD.producteur = '00' AND NOT EXISTS (SELECT 1 FROM sandbox_planches WHERE proprietaire_id = OLD.proprietaire_id AND id = OLD.planche_id))
      OR (OLD.producteur = '01' AND NOT EXISTS (SELECT 1 FROM studio_variants WHERE id = OLD.variante_id)) THEN
      RETURN OLD;
    END IF;
  ELSIF OLD.retiree_le IS NULL AND NEW.retiree_le IS NOT NULL
    AND (to_jsonb(NEW) - 'retiree_le') = (to_jsonb(OLD) - 'retiree_le') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'studio05_remise_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_remise_garde
  BEFORE UPDATE OR DELETE ON studio05_remises
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_remise();

-- 00 : une Planche de l'auteur de l'étude. 01 : un dessin du projet de la publication.
CREATE FUNCTION studio05_verifier_remise() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM studio05_publications p JOIN studio05_etudes e ON e.id = p.etude_id
     WHERE p.id = NEW.publication_id AND NEW.retiree_le IS NULL
       AND CASE NEW.producteur WHEN '00' THEN NEW.proprietaire_id = e.utilisateur_id
         ELSE EXISTS (SELECT 1 FROM studio_variants v JOIN studio_studies s ON s.id = v.study_id
           WHERE v.id = NEW.variante_id AND s.project_id = p.projet_id) END
  ) THEN
    RAISE EXCEPTION 'studio05_remise_hors_portee' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio05_remise_verifiee
  BEFORE INSERT ON studio05_remises
  FOR EACH ROW EXECUTE FUNCTION studio05_verifier_remise();
