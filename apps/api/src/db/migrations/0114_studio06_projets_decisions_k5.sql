-- ECO-L08b-2 (Studio 06) : étude économique rattachée à un projet, et décision K5 de sa transmission au Parcours.
-- Décisions de Roch (21.12.2026) : chaque projet a sa propre étude économique ; l'autorité de décision K5 est, pour le
-- moment, l'administrateur de Fadi (rôle de plateforme « admin » existant, aucun rôle nouveau).

-- 1. Rattachement. Le projet n'est pas une clé étrangère : la purge d'un projet ne doit pas être bloquée par une étude ;
-- les droits du projet sont relus par le serveur à chaque geste, un projet disparu ferme l'étude rattachée (404).
-- Une étude se rattache une fois, à un seul projet, et n'en change plus.
ALTER TABLE studio06_etudes ADD COLUMN projet_id text;

CREATE FUNCTION studio06_garder_rattachement() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.projet_id IS NOT NULL AND NEW.projet_id IS DISTINCT FROM OLD.projet_id THEN
    RAISE EXCEPTION 'studio06_rattachement_immuable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio06_rattachement_garde
  BEFORE UPDATE OF projet_id ON studio06_etudes
  FOR EACH ROW EXECUTE FUNCTION studio06_garder_rattachement();

-- Le document d'une révision peut désormais être rattaché à un projet ; il doit alors nommer le projet de l'étude.
ALTER TABLE studio06_etudes_versions DROP CONSTRAINT studio06_etudes_versions_document_check;
ALTER TABLE studio06_etudes_versions ADD CONSTRAINT studio06_etudes_versions_document_check CHECK (
  jsonb_typeof(document) = 'object'
  AND document->>'format' = 'studio06.etude-economique/1'
  AND document->'rattachement'->>'type' IN ('autonome', 'projet')
) NOT VALID;

CREATE FUNCTION studio06_verifier_rattachement() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  projet text;
BEGIN
  SELECT projet_id INTO projet FROM studio06_etudes WHERE id = NEW.etude_id;
  IF NEW.document->'rattachement'->>'type' = 'projet' THEN
    IF projet IS NULL OR NEW.document->'rattachement'->>'projectId' IS DISTINCT FROM projet THEN
      RAISE EXCEPTION 'studio06_rattachement_divergent' USING ERRCODE = '23514';
    END IF;
  ELSIF projet IS NOT NULL THEN
    RAISE EXCEPTION 'studio06_rattachement_divergent' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio06_version_rattachement
  BEFORE INSERT ON studio06_etudes_versions
  FOR EACH ROW EXECUTE FUNCTION studio06_verifier_rattachement();

-- 2. Décisions K5. Une proposition de transmission porte le contenu K5 (études et conclusions, références et
-- empreintes, sans montant) d'une publication figée ; elle naît « non-validee ». Seul un administrateur la tranche :
-- « approuvee » ou « retiree » ; une décision approuvée peut ensuite être retirée, jamais rouverte. Le contenu, la
-- publication, le projet et le demandeur ne changent jamais.
CREATE TABLE studio06_decisions_k5 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publication_id bigint NOT NULL REFERENCES studio06_publications(id) ON DELETE CASCADE,
  projet_id text NOT NULL,
  requete_id uuid NOT NULL,
  demandeur_id text NOT NULL,
  etudes jsonb NOT NULL CHECK (jsonb_typeof(etudes) = 'array' AND jsonb_array_length(etudes) > 0),
  conclusions jsonb NOT NULL CHECK (jsonb_typeof(conclusions) = 'array'),
  etat text NOT NULL DEFAULT 'non-validee' CHECK (etat IN ('non-validee', 'approuvee', 'retiree')),
  decide_par text,
  decide_le timestamptz,
  motif text CHECK (motif IS NULL OR length(motif) BETWEEN 1 AND 2000),
  cree_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (publication_id, requete_id),
  CHECK ((etat = 'non-validee') = (decide_par IS NULL AND decide_le IS NULL))
);

CREATE INDEX studio06_decisions_k5_etat_idx ON studio06_decisions_k5(etat, id);
CREATE INDEX studio06_decisions_k5_publication_idx ON studio06_decisions_k5(publication_id, id);

CREATE FUNCTION studio06_garder_decision_k5() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM studio06_publications WHERE id = OLD.publication_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'studio06_decision_immuable' USING ERRCODE = '23514';
  END IF;
  IF NEW.publication_id IS DISTINCT FROM OLD.publication_id OR NEW.projet_id IS DISTINCT FROM OLD.projet_id
    OR NEW.requete_id IS DISTINCT FROM OLD.requete_id OR NEW.demandeur_id IS DISTINCT FROM OLD.demandeur_id
    OR NEW.etudes IS DISTINCT FROM OLD.etudes OR NEW.conclusions IS DISTINCT FROM OLD.conclusions
    OR NEW.cree_le IS DISTINCT FROM OLD.cree_le THEN
    RAISE EXCEPTION 'studio06_decision_immuable' USING ERRCODE = '23514';
  END IF;
  IF NOT ((OLD.etat = 'non-validee' AND NEW.etat IN ('approuvee', 'retiree'))
       OR (OLD.etat = 'approuvee' AND NEW.etat = 'retiree')) THEN
    RAISE EXCEPTION 'studio06_decision_transition_interdite' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio06_decision_k5_gardee
  BEFORE UPDATE OR DELETE ON studio06_decisions_k5
  FOR EACH ROW EXECUTE FUNCTION studio06_garder_decision_k5();
