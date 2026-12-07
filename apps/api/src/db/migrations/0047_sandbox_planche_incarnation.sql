-- F23.R : l'identité d'une incarnation est attribuée par PostgreSQL à la création,
-- jamais renvoyée par le navigateur dans un PUT de dessin. Pas de nouvelle table.
-- Expand (README des migrations, règle « defaut-volatil ») : colonne ajoutée sans défaut, défaut posé ensuite (seules
-- les nouvelles lignes le prennent, sans réécriture), lignes existantes remplies par un lot borné, puis non-nullité
-- imposée aux écritures par un CHECK NOT VALID. VALIDATE CONSTRAINT et SET NOT NULL viendront dans une migration
-- suivante (aucune ligne vide n'est possible après la garde ci-dessous).
-- Retour arrière : l'image précédente ignore la colonne ; le défaut remplit les lignes qu'elle crée.
ALTER TABLE sandbox_planches ADD COLUMN IF NOT EXISTS incarnation uuid;
ALTER TABLE sandbox_planches ALTER COLUMN incarnation SET DEFAULT gen_random_uuid();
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
ALTER TABLE sandbox_planches ADD CONSTRAINT sandbox_planches_incarnation_presente CHECK (incarnation IS NOT NULL) NOT VALID;
