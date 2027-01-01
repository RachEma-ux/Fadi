-- QA-29 : envois d'une publication Studio 05 vers une étude économique Studio 06, et leurs reçus.
-- Une ligne par couple publication / étude destinataire : le renvoi rend le même reçu. Aucune valeur n'est copiée ici :
-- la publication figée est relue, avec les droits courants, à chaque lecture. L'empreinte est celle du contenu envoyé
-- (contrat studio05.resultat-publie/1), calculée par le serveur. Expéditeur et destinataire sont le même compte et le
-- même projet : les études de site et les études économiques ne sont visibles que de leur auteur.
CREATE TABLE studio05_envois (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publication_id bigint NOT NULL REFERENCES studio05_publications(id) ON DELETE CASCADE,
  etude06_id bigint NOT NULL REFERENCES studio06_etudes(id) ON DELETE CASCADE,
  projet_id text NOT NULL,
  requete_id uuid NOT NULL,
  empreinte text NOT NULL CHECK (empreinte ~ '^[a-f0-9]{64}$'),
  mesures integer NOT NULL CHECK (mesures > 0),
  envoye_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (publication_id, etude06_id),
  UNIQUE (publication_id, requete_id)
);

CREATE INDEX studio05_envois_etude06_idx ON studio05_envois(etude06_id, id);

-- Un reçu est immuable ; il disparaît avec la publication ou avec l'étude destinataire.
CREATE FUNCTION studio05_garder_envoi() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (NOT EXISTS (SELECT 1 FROM studio05_publications WHERE id = OLD.publication_id)
    OR NOT EXISTS (SELECT 1 FROM studio06_etudes WHERE id = OLD.etude06_id)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio05_envoi_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_envoi_garde
  BEFORE UPDATE OR DELETE ON studio05_envois
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_envoi();

CREATE FUNCTION studio05_verifier_envoi() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM studio05_publications p
      JOIN studio05_etudes s ON s.id = p.etude_id
      JOIN studio06_etudes e ON e.utilisateur_id = s.utilisateur_id AND e.projet_id = p.projet_id
     WHERE p.id = NEW.publication_id AND e.id = NEW.etude06_id AND p.projet_id = NEW.projet_id
  ) THEN
    RAISE EXCEPTION 'studio05_envoi_hors_projet' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio05_envoi_verifie
  BEFORE INSERT ON studio05_envois
  FOR EACH ROW EXECUTE FUNCTION studio05_verifier_envoi();
