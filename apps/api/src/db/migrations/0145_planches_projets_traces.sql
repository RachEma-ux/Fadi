-- Trace des projets d'une Planche (22 décembre 2026). `projets_contenus` dit où une Planche est rattachée aujourd'hui ;
-- son auteur la détache en effaçant la ligne. Cette table garde chaque projet auquel elle l'a été, ou dont elle a partagé
-- le site (`tracerProjets`, écrit par l'API), et les emplacements qu'elle portait depuis : le droit d'export est relu sur chacun, pour elle et pour toute Planche du même lieu.
-- `projet_id` n'est pas une clé étrangère : un projet supprimé reste dans la trace. `propre_supprime` dit alors que le compte
-- en était le propriétaire : son propre projet ne lui retient plus rien, celui d'un autre retient toujours.
-- `lieu` : longitude, latitude, est, nord et système déclarés, sans aucun texte de lieu ; objet vide si rien n'est déclaré.
-- Elle suit le compte : effacée avec lui (`account-jobs.ts`), servie par aucune route, écrite dans aucun journal.
-- Écrite par des déclencheurs, quel que soit le chemin qui rattache ou enregistre. L'ancien code l'ignore.
CREATE TABLE planches_projets_traces (
  proprietaire_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  planche_id text NOT NULL,
  projet_id text NOT NULL,
  lieu jsonb NOT NULL,
  propre_supprime boolean NOT NULL DEFAULT false,
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proprietaire_id, planche_id, projet_id, lieu)
);
CREATE INDEX planches_projets_traces_projet_idx ON planches_projets_traces (projet_id);

CREATE FUNCTION tracer_projet_supprime() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE planches_projets_traces SET propre_supprime = true WHERE projet_id = OLD.id AND proprietaire_id = OLD.owner_id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER projects_trace AFTER DELETE ON projects FOR EACH ROW EXECUTE FUNCTION tracer_projet_supprime();

CREATE FUNCTION planche_lieu(modele jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'longitude', CASE WHEN jsonb_typeof(r #> '{emplacement,longitude}') = 'number' THEN r #> '{emplacement,longitude}' END,
    'latitude', CASE WHEN jsonb_typeof(r #> '{emplacement,latitude}') = 'number' THEN r #> '{emplacement,latitude}' END,
    'e', CASE WHEN jsonb_typeof(r #> '{pointDeBase,e}') = 'number' THEN r #> '{pointDeBase,e}' END,
    'n', CASE WHEN jsonb_typeof(r #> '{pointDeBase,n}') = 'number' THEN r #> '{pointDeBase,n}' END,
    'systeme', left(r #>> '{pointDeBase,systeme}', 200)))
  FROM (SELECT modele #> '{annotations,reglages}' AS r) x;
$$;

CREATE FUNCTION tracer_planche_rattachee() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- Même verrou que l'enregistrement d'une Planche : son emplacement ne change pas entre la lecture et la trace.
  PERFORM pg_advisory_xact_lock(hashtext('sandbox_planches:' || NEW.auteur_id));
  INSERT INTO planches_projets_traces (proprietaire_id, planche_id, projet_id, lieu)
    VALUES (NEW.auteur_id, NEW.cible, NEW.projet_id,
      coalesce((SELECT planche_lieu(s.modele) FROM sandbox_planches s WHERE s.proprietaire_id = NEW.auteur_id AND s.id = NEW.cible), '{}'::jsonb))
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
CREATE TRIGGER projets_contenus_trace AFTER INSERT OR UPDATE OF cible, projet_id, detache_le ON projets_contenus
  FOR EACH ROW WHEN (NEW.genre = 'planche') EXECUTE FUNCTION tracer_planche_rattachee();

CREATE FUNCTION tracer_planche_deplacee() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM planches_projets_traces WHERE proprietaire_id = NEW.proprietaire_id AND planche_id = NEW.id) THEN
    INSERT INTO planches_projets_traces (proprietaire_id, planche_id, projet_id, lieu, propre_supprime)
      SELECT DISTINCT t.proprietaire_id, t.planche_id, t.projet_id, l.lieu, t.propre_supprime
        FROM planches_projets_traces t, (SELECT planche_lieu(NEW.modele) AS lieu) l
       WHERE t.proprietaire_id = NEW.proprietaire_id AND t.planche_id = NEW.id
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER sandbox_planches_trace AFTER INSERT OR UPDATE OF modele ON sandbox_planches
  FOR EACH ROW EXECUTE FUNCTION tracer_planche_deplacee();

-- Rattachements présents, ceux que le propriétaire a retirés compris.
INSERT INTO planches_projets_traces (proprietaire_id, planche_id, projet_id, lieu)
  SELECT c.auteur_id, c.cible, c.projet_id, coalesce(planche_lieu(s.modele), '{}'::jsonb)
    FROM projets_contenus c LEFT JOIN sandbox_planches s ON s.proprietaire_id = c.auteur_id AND s.id = c.cible
   WHERE c.genre = 'planche'
  ON CONFLICT DO NOTHING;

-- Lien de consultation créé avec la position : sa copie sans elle, composée à la création, servie dès que le droit d'export
-- manque. NULL sur un lien sans position ; un lien avec position qui n'en a pas ne sert rien. L'ancien code l'ignore.
ALTER TABLE sandbox_consultations ADD COLUMN IF NOT EXISTS modele_sans_position jsonb;
