-- X-229 (Studio 05) : l'approbation d'une publication atteste la limite d'emprise au sol qu'elle porte, à condition que
-- la personne qui approuve puisse lire la limite et son document. La base garde alors l'empreinte du document qu'elle
-- pouvait lire, posée avec l'approbation seulement et jamais changée ensuite. Vide : l'approbation n'atteste aucune
-- limite, ce qui est le cas de toutes les décisions prises avant cette migration.
-- `limite_attestee_le` donne l'ordre des attestations d'un projet : la dernière est la seule retenue. Une décision encore
-- approuvée peut être attestée de nouveau, avec le même document : seule cette date avance.
-- Retour arrière : la version précédente ignore les deux colonnes et le déclencheur garde toutes ses règles d'avant.
ALTER TABLE studio05_decisions_k5 ADD COLUMN limite_document_lue text, ADD COLUMN limite_attestee_le timestamptz;
ALTER TABLE studio05_decisions_k5 ADD CONSTRAINT studio05_decisions_k5_limite_ck
  CHECK ((limite_document_lue IS NULL) = (limite_attestee_le IS NULL) AND (limite_document_lue IS NULL OR (etat <> 'non-validee' AND limite_document_lue ~ '^[a-f0-9]{64}$'))) NOT VALID;
ALTER TABLE studio05_decisions_k5 VALIDATE CONSTRAINT studio05_decisions_k5_limite_ck;

CREATE OR REPLACE FUNCTION studio05_garder_decision_k5() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = NEW.publication_id AND projet_id = NEW.projet_id) THEN
      RAISE EXCEPTION 'studio05_decision_hors_projet' USING ERRCODE = '23514';
    END IF;
    IF NEW.limite_document_lue IS NOT NULL OR NEW.limite_attestee_le IS NOT NULL THEN
      RAISE EXCEPTION 'studio05_limite_sans_approbation' USING ERRCODE = '23514';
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
  -- Limite attestée de nouveau : la date avance, et rien d'autre ne change.
  IF OLD.etat = 'approuvee' AND NEW.etat = 'approuvee' AND OLD.limite_document_lue IS NOT NULL
    AND NEW.limite_attestee_le > OLD.limite_attestee_le AND NEW.limite_document_lue = OLD.limite_document_lue
    AND NEW.decide_par IS NOT DISTINCT FROM OLD.decide_par AND NEW.decide_le IS NOT DISTINCT FROM OLD.decide_le
    AND NEW.motif IS NOT DISTINCT FROM OLD.motif THEN
    RETURN NEW;
  END IF;
  IF NOT ((OLD.etat = 'non-validee' AND NEW.etat IN ('approuvee', 'retiree'))
       OR (OLD.etat = 'approuvee' AND NEW.etat = 'retiree')) THEN
    RAISE EXCEPTION 'studio05_decision_transition_interdite' USING ERRCODE = '23514';
  END IF;
  -- L'empreinte du document se pose avec l'approbation, et doit être celle du document que la publication cite.
  IF (NEW.limite_document_lue IS DISTINCT FROM OLD.limite_document_lue OR NEW.limite_attestee_le IS DISTINCT FROM OLD.limite_attestee_le)
    AND NOT (OLD.etat = 'non-validee' AND NEW.etat = 'approuvee' AND EXISTS (
      SELECT 1 FROM studio05_publications p
       WHERE p.id = NEW.publication_id AND p.rapport->'limiteEmprise'->'document'->>'empreinte' = NEW.limite_document_lue)) THEN
    RAISE EXCEPTION 'studio05_limite_sans_approbation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
