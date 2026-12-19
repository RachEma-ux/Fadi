-- F23.R : reprise des Planches existantes (incarnation de 0047), séparée de l'expansion (réserve de Dot sur #767).
-- Une UPDATE ne prend que ROW EXCLUSIVE : l'ancienne image lit sans attendre pendant toute la reprise ; seule une
-- écriture sur une ligne déjà reprise attend la fin de la transaction.
-- bd: reprise (lots bornés à 50 000 Planches sans incarnation, répétés jusqu'à épuisement ; idempotent : ne touche que
-- les lignes encore vides). Le migrateur n'exécute ce fichier qu'une fois : toutes les lignes sont adoptées ici, et la
-- garde qui suit fait échouer la migration entière (rien n'est appliqué) s'il en restait une (contre-revue #767).
DO $$
DECLARE n integer;
BEGIN
  LOOP
    UPDATE sandbox_planches SET incarnation = gen_random_uuid()
      WHERE (proprietaire_id, id) IN (SELECT proprietaire_id, id FROM sandbox_planches WHERE incarnation IS NULL LIMIT 50000);
    GET DIAGNOSTICS n = ROW_COUNT;
    EXIT WHEN n = 0;
  END LOOP;
  IF EXISTS (SELECT 1 FROM sandbox_planches WHERE incarnation IS NULL) THEN
    RAISE EXCEPTION 'F23.R : Planches sans incarnation après la reprise';
  END IF;
END $$;
-- La non-nullité imposée aux écritures est dans 0051 : prendre ici le verrou de l'ADD CONSTRAINT, après des lignes
-- verrouillées par la reprise, fait un interblocage avec une écriture de l'ancienne image (mesuré sur base peuplée).
