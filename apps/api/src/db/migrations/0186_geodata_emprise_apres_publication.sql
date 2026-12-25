-- LIV-004 : une version publiée sans emprise couverte peut en recevoir une, une seule fois. Rien d'autre ne change : la
-- géométrie et sa base passent ensemble de NULL à une valeur, puis sont figées comme les autres colonnes. Une version
-- retirée reste figée en entier. Retour arrière : l'ancien code ne fait jamais cette mise à jour.
CREATE OR REPLACE FUNCTION geodata_version_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.etat <> 'preparation' AND OLD.espace_id IS NULL THEN RAISE EXCEPTION 'geodata_version_publiee_non_effacable'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.etat = 'preparation' THEN RETURN NEW; END IF;
  IF OLD.etat = 'retiree' THEN RAISE EXCEPTION 'geodata_version_immuable'; END IF;
  IF OLD.etat = 'publiee' AND NEW.etat = 'publiee'
     AND OLD.emprise_couverte IS NULL AND OLD.emprise_couverte_base IS NULL
     AND NEW.emprise_couverte IS NOT NULL AND NEW.emprise_couverte_base IS NOT NULL
     AND (to_jsonb(NEW) - ARRAY['emprise_couverte', 'emprise_couverte_base']) = (to_jsonb(OLD) - ARRAY['emprise_couverte', 'emprise_couverte_base']) THEN
    RETURN NEW;
  END IF;
  IF NEW.etat <> 'retiree' OR (to_jsonb(NEW) - ARRAY['etat', 'retiree_le', 'motif_retrait']) <> (to_jsonb(OLD) - ARRAY['etat', 'retiree_le', 'motif_retrait']) THEN
    RAISE EXCEPTION 'geodata_version_immuable';
  END IF;
  RETURN NEW;
END;
$$;
