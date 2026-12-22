-- ECO-L08b-4 (Studio 06) : la suppression d'un projet efface les études économiques qui lui sont rattachées.
-- Le rattachement n'est pas une clé étrangère (0114) : la purge du projet n'est pas bloquée, mais l'étude, ses révisions,
-- ses publications et ses décisions K5 restaient en base, contenu du projet compris. La garde de l'étude (0103) admet
-- désormais sa suppression quand son compte a disparu (comme avant) ou quand son projet de rattachement n'existe plus ;
-- la suppression part en cascade (révisions, sources, publications, décisions), chaque garde l'admettant une fois le
-- parent effacé. Le serveur efface ces études dans la transaction qui supprime le projet.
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
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.utilisateur_id) THEN
    RAISE EXCEPTION 'studio06_etude_a_archiver' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;
