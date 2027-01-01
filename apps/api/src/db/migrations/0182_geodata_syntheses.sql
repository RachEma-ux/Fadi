-- E21 · Synthèse d'une zone GeoData : critères, poids, seuils, opportunités et hypothèses de demande saisis par l'auteur.
-- Une ligne = une version figée. Aucune donnée n'est écrite ici, et aucune valeur du catalogue n'est gardée : le contenu
-- désigne seulement la source lue, relue à chaque affichage avec les droits du moment.
-- Privée : lue par son auteur seul, dans son espace personnel. Elle suit le compte, l'espace et la zone (cascade).
-- Table neuve : aucun verrou sur une table existante. Retour arrière : l'ancien code ne lit pas cette table.
CREATE TABLE geodata_syntheses (
  -- UUIDv7 créé par l'API (identifiant exposé, README des migrations).
  id uuid NOT NULL,
  espace_id text NOT NULL,
  auteur_id text NOT NULL,
  zone_id text NOT NULL,
  -- Révision de la zone lue par l'auteur : une zone modifiée depuis rend la version « à relire ».
  zone_revision integer NOT NULL,
  version integer NOT NULL,
  contenu jsonb NOT NULL,
  -- SHA-256 du contenu canonique.
  empreinte text NOT NULL,
  -- Clé de la demande du navigateur : la même demande renvoyée rend la même version.
  cle text,
  cree_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_syntheses_pkey PRIMARY KEY (id),
  -- Commence par zone_id et auteur_id : sert d'index à la clé étrangère de la zone et à la lecture de la dernière version.
  CONSTRAINT geodata_syntheses_zone_id_auteur_id_version_uq UNIQUE (zone_id, auteur_id, version),
  CONSTRAINT geodata_syntheses_auteur_id_cle_uq UNIQUE (auteur_id, cle),
  CONSTRAINT geodata_syntheses_espace_id_fk FOREIGN KEY (espace_id) REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  CONSTRAINT geodata_syntheses_auteur_id_fk FOREIGN KEY (auteur_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT geodata_syntheses_zone_id_fk FOREIGN KEY (zone_id) REFERENCES geodata_zones (id) ON DELETE CASCADE,
  CONSTRAINT geodata_syntheses_zone_revision_ck CHECK (zone_revision >= 1),
  CONSTRAINT geodata_syntheses_version_ck CHECK (version >= 1),
  CONSTRAINT geodata_syntheses_contenu_ck CHECK (((contenu->>'format') = 'geodata-synthese/1') IS TRUE),
  CONSTRAINT geodata_syntheses_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  CONSTRAINT geodata_syntheses_cle_ck CHECK (cle IS NULL OR cle ~ '^[A-Za-z0-9_-]{8,100}$')
);
CREATE INDEX geodata_syntheses_espace_id_idx ON geodata_syntheses (espace_id);

-- Version figée : jamais modifiée ; effacée seulement avec son compte, son espace ou sa zone.
CREATE FUNCTION geodata_synthese_immuable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 AND (
    NOT EXISTS (SELECT 1 FROM geodata_espaces WHERE id = OLD.espace_id)
    OR NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.auteur_id)
    OR NOT EXISTS (SELECT 1 FROM geodata_zones WHERE id = OLD.zone_id)
  ) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Version de synthèse immuable';
END;
$$;
CREATE TRIGGER geodata_syntheses_no_update BEFORE UPDATE OR DELETE ON geodata_syntheses
  FOR EACH ROW EXECUTE FUNCTION geodata_synthese_immuable();
