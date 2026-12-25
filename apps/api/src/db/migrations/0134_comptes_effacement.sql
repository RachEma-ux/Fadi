-- Suppression d'un compte (22 décembre 2026) : le travail du compte est effacé avec lui, dans la transaction qui le ferme.
-- `effacement_annonce_le` : date à laquelle la suppression a été programmée depuis un écran qui dit ce qui est effacé et ce
-- qui reste. Vide, ou antérieure à la demande en cours = traitement précédent, rien de plus n'est effacé. Une colonne
-- ajoutée, sans valeur : l'ancien code l'ignore et les gardes gardent leurs refus (retour arrière sans reprise).
-- `effacement_avis_id` : courriel qui porte cette annonce quand un administrateur programme la suppression. La date n'est
-- posée qu'une fois ce courriel remis au serveur d'envoi ; la file étant purgée, ce n'est pas une clé étrangère.
ALTER TABLE users ADD COLUMN IF NOT EXISTS effacement_annonce_le timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS effacement_avis_id text;
-- `effacement_fait_le` : le travail a été effacé. Vide sur un compte fermé et prévenu : l'effacement promis reste à faire, à sa
-- date (« Anonymiser maintenant » sur une suppression demandée par la personne).
ALTER TABLE users ADD COLUMN IF NOT EXISTS effacement_fait_le timestamptz;

-- Compte fermé dont l'effacement a été annoncé et n'est pas encore fait : seul cas où les gardes ci-dessous admettent une suppression de plus.
CREATE OR REPLACE FUNCTION compte_a_effacer(compte text) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = compte AND u.status = 'closed' AND u.effacement_annonce_le >= u.deletion_requested_at AND u.effacement_fait_le IS NULL);
$$;

-- Étude publiée dans un projet qui existe encore : elle reste à ce projet, avec ses sources et ses décisions.
CREATE OR REPLACE FUNCTION studio05_garder_etude() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.utilisateur_id IS DISTINCT FROM OLD.utilisateur_id THEN
      RAISE EXCEPTION 'studio05_proprietaire_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.projet_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE id = OLD.projet_id) THEN
    RETURN OLD;
  END IF;
  IF compte_a_effacer(OLD.utilisateur_id) AND NOT EXISTS (
    SELECT 1 FROM studio05_publications p JOIN projects j ON j.id = p.projet_id WHERE p.etude_id = OLD.id
  ) THEN
    RETURN OLD;
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.utilisateur_id) THEN
    RAISE EXCEPTION 'studio05_etude_a_archiver' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION studio06_garder_etude() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.utilisateur_id IS DISTINCT FROM OLD.utilisateur_id THEN
      RAISE EXCEPTION 'studio06_proprietaire_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.projet_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE id = OLD.projet_id) THEN
    RETURN OLD;
  END IF;
  -- Une publication économique ne cite pas de projet : le projet est celui de l'étude, ou de sa décision.
  IF compte_a_effacer(OLD.utilisateur_id) AND NOT EXISTS (
    SELECT 1 FROM studio06_publications p LEFT JOIN studio06_decisions_k5 d ON d.publication_id = p.id
      JOIN projects j ON j.id IN (OLD.projet_id, d.projet_id) WHERE p.etude_id = OLD.id
  ) THEN
    RETURN OLD;
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.utilisateur_id) THEN
    RAISE EXCEPTION 'studio06_etude_a_archiver' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION geodata_decoupage_garder_suppression() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF pg_trigger_depth() > 1 AND (
    NOT EXISTS (SELECT 1 FROM geodata_espaces WHERE id = OLD.espace_id)
    OR NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.auteur_id)
  ) THEN
    RETURN OLD;
  END IF;
  IF compte_a_effacer(OLD.auteur_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Découpage immuable, suppression directe interdite';
END;
$$;

CREATE OR REPLACE FUNCTION geodata_diagramme_immuable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 AND (
    NOT EXISTS (SELECT 1 FROM geodata_espaces WHERE id = OLD.espace_id)
    OR NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.auteur_id)
  ) THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' AND compte_a_effacer(OLD.auteur_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Révision de diagramme immuable';
END;
$$;

-- Feuille émise à une organisation : elle reste à cette organisation.
CREATE OR REPLACE FUNCTION sandbox_feuille_editions_immuable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    IF OLD.organisation_id IS NULL AND compte_a_effacer(OLD.proprietaire_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'feuille_edition_immuable : une édition émise ne se supprime pas (édition %)', OLD.ordre;
  END IF;
  IF (NEW.revoque_le IS NOT DISTINCT FROM OLD.revoque_le OR (OLD.revoque_le IS NULL AND NEW.revoque_le IS NOT NULL))
     AND (to_jsonb(NEW) - 'revoque_le') = (to_jsonb(OLD) - 'revoque_le') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'feuille_edition_immuable : seule la révocation se pose, une fois (édition %)', OLD.ordre;
END;
$$;

-- Émission transmise à un projet qui existe encore : elle reste à ce projet, avec ses décisions.
CREATE OR REPLACE FUNCTION sandbox_emission_immuable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  emise sandbox_emissions%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'sandbox_emissions' THEN emise := OLD;
    ELSE SELECT * INTO emise FROM sandbox_emissions WHERE id = OLD.emission;
    END IF;
    IF compte_a_effacer(emise.proprietaire_id) AND NOT EXISTS (SELECT 1 FROM projects WHERE id = emise.projet_id) THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION 'Une émission ou sa décision ne peut être modifiée ni supprimée';
END;
$$;
