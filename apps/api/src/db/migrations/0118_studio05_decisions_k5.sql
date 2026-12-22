-- ASP-L14c (Studio 05) : propositions de remise K5 d'une publication figée et décisions de l'administrateur de Fadi.
--
-- Décision de Roch (21.12.2026), reprise de Studio 06 à l'identique : l'autorité de décision K5 est l'administrateur
-- de Fadi (rôle de plateforme existant). Une proposition porte les références K5 de la publication (étude préfixée,
-- publication, révision, empreinte ; conclusion de l'auteur et son empreinte), jamais une copie du rapport.
-- Le contenu d'une proposition ne change jamais ; seul son état passe de « non validée » à « approuvée » ou
-- « retirée », puis d'« approuvée » à « retirée ». Deux garanties tenues par la base elle-même :
-- - une seule proposition vivante (non validée ou approuvée) par publication (index unique partiel) ;
-- - règle des quatre yeux : la personne qui a proposé ne tranche pas (contrainte).
CREATE TABLE studio05_decisions_k5 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publication_id bigint NOT NULL REFERENCES studio05_publications(id) ON DELETE CASCADE,
  projet_id text NOT NULL,
  requete_id uuid NOT NULL,
  demandeur_id text NOT NULL,
  etudes jsonb NOT NULL CHECK (jsonb_typeof(etudes) = 'array' AND jsonb_array_length(etudes) = 1),
  conclusions jsonb NOT NULL CHECK (jsonb_typeof(conclusions) = 'array' AND jsonb_array_length(conclusions) <= 1),
  etat text NOT NULL DEFAULT 'non-validee' CHECK (etat IN ('non-validee', 'approuvee', 'retiree')),
  decide_par text,
  decide_le timestamptz,
  motif text CHECK (motif IS NULL OR length(motif) BETWEEN 1 AND 2000),
  cree_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (publication_id, requete_id),
  CHECK ((etat = 'non-validee') = (decide_par IS NULL AND decide_le IS NULL)),
  CHECK (decide_par IS NULL OR decide_par <> demandeur_id)
);

CREATE INDEX studio05_decisions_k5_etat_idx ON studio05_decisions_k5(etat, id);
CREATE INDEX studio05_decisions_k5_publication_idx ON studio05_decisions_k5(publication_id, id);
CREATE UNIQUE INDEX studio05_decisions_k5_vivante_idx ON studio05_decisions_k5(publication_id)
  WHERE etat IN ('non-validee', 'approuvee');

CREATE FUNCTION studio05_garder_decision_k5() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = NEW.publication_id AND projet_id = NEW.projet_id) THEN
      RAISE EXCEPTION 'studio05_decision_hors_projet' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = OLD.publication_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'studio05_decision_immuable' USING ERRCODE = '23514';
  END IF;
  IF NEW.publication_id IS DISTINCT FROM OLD.publication_id OR NEW.projet_id IS DISTINCT FROM OLD.projet_id
    OR NEW.requete_id IS DISTINCT FROM OLD.requete_id OR NEW.demandeur_id IS DISTINCT FROM OLD.demandeur_id
    OR NEW.etudes IS DISTINCT FROM OLD.etudes OR NEW.conclusions IS DISTINCT FROM OLD.conclusions
    OR NEW.cree_le IS DISTINCT FROM OLD.cree_le THEN
    RAISE EXCEPTION 'studio05_decision_immuable' USING ERRCODE = '23514';
  END IF;
  IF NOT ((OLD.etat = 'non-validee' AND NEW.etat IN ('approuvee', 'retiree'))
       OR (OLD.etat = 'approuvee' AND NEW.etat = 'retiree')) THEN
    RAISE EXCEPTION 'studio05_decision_transition_interdite' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio05_decision_k5_gardee
  BEFORE INSERT OR UPDATE OR DELETE ON studio05_decisions_k5
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_decision_k5();
