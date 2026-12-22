-- GEO-OSM : cache des mailles OpenStreetMap lues à l'emprise (voirie et bâti voisin) et journal des requêtes vers le
-- fournisseur Overpass réglé. Une maille est une case fixe de 0,01° (« i_j ») ; elle est lue entière ou « non évaluée »
-- avec son motif, jamais vide par défaut. Les objets d'une maille lue sont gardés tels que la source les écrit (GeoJSON,
-- propriétés déclarées), avec l'empreinte de la fiche de connecteur en vigueur à la lecture (docs/geodata/sources/
-- connecteurs/) : une fiche modifiée ne change pas la référence des mailles déjà lues.
--
-- Cache PAR ESPACE (décision du coordinateur, 22.12.2026) : une maille lue par un espace n'est ni servie, ni signalée
-- (état « en cache », date de lecture, emprise du catalogue, refus de la Planche) à un autre espace ; pour lui elle est
-- exactement une maille jamais lue. Le cache n'est donc pas partagé entre espaces (sa base OSM datée trahirait une
-- lecture antérieure). Le journal garde l'espace demandeur et l'empreinte de la fiche de chaque requête : le budget du
-- fournisseur se compte sur toutes les requêtes du jour, l'écran n'affiche que celles de l'espace. Aucune donnée de site
-- n'y est écrite.
--
-- Verrous : deux tables neuves ; seule la redéfinition de la contrainte des rôles de geodata_fichiers (fin du fichier)
-- prend un verrou bref sur cette table, NOT VALID (aucun parcours des lignes).
--
-- Conservation (purge horaire `geodata_osm_retention_job`, `lib/geodata/osm-retention.ts`, par lots de 5 000) :
--  - journal : 30 jours (D-BD-11, durée des données techniques). Le budget ne lit que le jour courant ; 30 jours gardent
--    la trace de la consommation du fournisseur. En ajout seul : aucune modification, et aucune suppression d'une ligne
--    de moins de 30 jours (déclencheur ; aucun REVOKE, il serait perdu à la restauration, modèle 0011). Sans clé
--    étrangère vers l'espace : la suppression d'un espace ne peut pas effacer une ligne de moins de 30 jours.
--  - cache : 90 jours après la dernière lecture réussie (trois fois la validité de 30 jours d'une maille lue), ou après
--    la dernière tentative pour une maille jamais lue ; une relecture qui échoue ne prolonge pas une maille lue. Au-delà,
--    elle n'est plus servie même en secours et sa relecture la recrée. Supprimée avec son espace.
CREATE TABLE geodata_osm_mailles (
  espace_id text NOT NULL,
  couche text NOT NULL,
  maille text NOT NULL,
  etat text NOT NULL,
  motif text,
  base_osm timestamptz,
  lue_le timestamptz,
  tentee_le timestamptz NOT NULL DEFAULT now(),
  nb_objets integer NOT NULL DEFAULT 0,
  ecartes integer NOT NULL DEFAULT 0,
  objets jsonb NOT NULL DEFAULT '[]'::jsonb,
  fiche_empreinte text,
  CONSTRAINT geodata_osm_mailles_pkey PRIMARY KEY (espace_id, couche, maille),
  CONSTRAINT geodata_osm_mailles_espace_id_fk FOREIGN KEY (espace_id) REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  CONSTRAINT geodata_osm_mailles_couche_ck CHECK (couche IN ('voirie', 'bati')),
  CONSTRAINT geodata_osm_mailles_maille_ck CHECK (maille ~ '^-?[0-9]{1,5}_-?[0-9]{1,4}$'),
  CONSTRAINT geodata_osm_mailles_etat_ck CHECK (etat IN ('lue', 'non-evaluee')),
  CONSTRAINT geodata_osm_mailles_nb_objets_ck CHECK (nb_objets >= 0),
  CONSTRAINT geodata_osm_mailles_ecartes_ck CHECK (ecartes >= 0),
  CONSTRAINT geodata_osm_mailles_fiche_empreinte_ck CHECK (fiche_empreinte IS NULL OR fiche_empreinte ~ '^[0-9a-f]{64}$'),
  CONSTRAINT geodata_osm_mailles_motif_ck CHECK (
    (etat = 'lue' AND lue_le IS NOT NULL AND fiche_empreinte IS NOT NULL) OR (etat = 'non-evaluee' AND motif IS NOT NULL))
);
CREATE INDEX geodata_osm_mailles_tentee_le_idx ON geodata_osm_mailles (tentee_le);
CREATE INDEX geodata_osm_mailles_lue_le_idx ON geodata_osm_mailles (lue_le);

CREATE TABLE geodata_osm_requetes (
  id bigint GENERATED ALWAYS AS IDENTITY,
  espace_id text NOT NULL,
  faite_le timestamptz NOT NULL DEFAULT now(),
  couche text NOT NULL,
  statut integer,
  fiche_empreinte text NOT NULL,
  CONSTRAINT geodata_osm_requetes_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_osm_requetes_couche_ck CHECK (couche IN ('voirie', 'bati')),
  CONSTRAINT geodata_osm_requetes_fiche_empreinte_ck CHECK (fiche_empreinte ~ '^[0-9a-f]{64}$')
);
CREATE INDEX geodata_osm_requetes_faite_le_idx ON geodata_osm_requetes (faite_le);
CREATE INDEX geodata_osm_requetes_espace_faite_le_idx ON geodata_osm_requetes (espace_id, faite_le);

CREATE FUNCTION geodata_osm_requetes_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.faite_le < now() - interval '30 days' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'geodata_osm_requete_immuable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER geodata_osm_requetes_no_update BEFORE UPDATE OR DELETE ON geodata_osm_requetes
  FOR EACH ROW EXECUTE FUNCTION geodata_osm_requetes_immuable();

-- L'heure d'une requête est celle de la base, jamais celle fournie à l'écriture : une ligne ne peut pas être antidatée
-- pour sortir du budget du jour ou de la garde des 30 jours.
CREATE FUNCTION geodata_osm_requetes_heure() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.faite_le := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER geodata_osm_requetes_heure BEFORE INSERT ON geodata_osm_requetes
  FOR EACH ROW EXECUTE FUNCTION geodata_osm_requetes_heure();

-- Fiches de connecteur à la demande (`connecteurs/*.json` du dossier des sources, règle du 22.12.2026) : archivées telles
-- quelles comme tout fichier livré (D-GD-29), sous le rôle `connecteur`. Les rôles existants (jusqu'à `champ`, 0033) sont
-- repris ; NOT VALID comme les migrations précédentes du rôle (aucun parcours de la table).
ALTER TABLE geodata_fichiers
  DROP CONSTRAINT IF EXISTS geodata_fichiers_role_check,
  ADD CONSTRAINT geodata_fichiers_role_check
  CHECK (role IN ('fiche', 'donnees', 'correspondance', 'extrait', 'declaration', 'reference', 'decoupage', 'prix', 'import-prix', 'registre', 'colorgram', 'champ', 'connecteur')) NOT VALID;
