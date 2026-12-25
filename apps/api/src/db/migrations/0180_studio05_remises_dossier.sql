-- Remises d'une publication Studio 05 à un dossier de conception du même projet (04), pour consultation. Mêmes règles que
-- pour un dessin (0159) : rien n'est copié, le dossier et ses fichiers ne changent pas, une seule remise vivante par
-- publication et par dossier, retrait par l'auteur une seule fois. Le reçu disparaît avec sa publication ou son dossier.
ALTER TABLE studio05_remises
  ADD COLUMN dossier_id text REFERENCES studio_dossiers(id) ON DELETE CASCADE,
  DROP CONSTRAINT studio05_remises_producteur_check,
  ADD CONSTRAINT studio05_remises_producteur_check CHECK (producteur IN ('00', '01', '04')),
  DROP CONSTRAINT studio05_remises_destination,
  ADD CONSTRAINT studio05_remises_destination CHECK (CASE producteur
    WHEN '00' THEN proprietaire_id IS NOT NULL AND planche_id IS NOT NULL AND variante_id IS NULL AND dossier_id IS NULL AND retiree_le IS NULL
    WHEN '01' THEN proprietaire_id IS NULL AND planche_id IS NULL AND variante_id IS NOT NULL AND dossier_id IS NULL
    ELSE proprietaire_id IS NULL AND planche_id IS NULL AND variante_id IS NULL AND dossier_id IS NOT NULL END);

CREATE UNIQUE INDEX studio05_remises_dossier_uq ON studio05_remises(dossier_id, publication_id) WHERE producteur = '04' AND retiree_le IS NULL;
CREATE INDEX studio05_remises_dossier_idx ON studio05_remises(dossier_id) WHERE producteur = '04';

CREATE OR REPLACE FUNCTION studio05_garder_remise() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = OLD.publication_id)
      OR (OLD.producteur = '00' AND NOT EXISTS (SELECT 1 FROM sandbox_planches WHERE proprietaire_id = OLD.proprietaire_id AND id = OLD.planche_id))
      OR (OLD.producteur = '01' AND NOT EXISTS (SELECT 1 FROM studio_variants WHERE id = OLD.variante_id))
      OR (OLD.producteur = '04' AND NOT EXISTS (SELECT 1 FROM studio_dossiers WHERE id = OLD.dossier_id)) THEN
      RETURN OLD;
    END IF;
  ELSIF OLD.retiree_le IS NULL AND NEW.retiree_le IS NOT NULL
    AND (to_jsonb(NEW) - 'retiree_le') = (to_jsonb(OLD) - 'retiree_le') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'studio05_remise_immuable' USING ERRCODE = '23514';
END;
$$;

-- 00 : une Planche de l'auteur de l'étude. 01 et 04 : un dessin ou un dossier du projet de la publication.
CREATE OR REPLACE FUNCTION studio05_verifier_remise() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM studio05_publications p JOIN studio05_etudes e ON e.id = p.etude_id
     WHERE p.id = NEW.publication_id AND NEW.retiree_le IS NULL
       AND CASE NEW.producteur WHEN '00' THEN NEW.proprietaire_id = e.utilisateur_id
         WHEN '01' THEN EXISTS (SELECT 1 FROM studio_variants v JOIN studio_studies s ON s.id = v.study_id
           WHERE v.id = NEW.variante_id AND s.project_id = p.projet_id)
         ELSE EXISTS (SELECT 1 FROM studio_dossiers d JOIN studio_studies s ON s.id = d.study_id
           WHERE d.id = NEW.dossier_id AND s.project_id = p.projet_id) END
  ) THEN
    RAISE EXCEPTION 'studio05_remise_hors_portee' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
