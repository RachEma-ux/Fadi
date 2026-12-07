-- F23.R : l'identité d'une incarnation est attribuée par PostgreSQL à la création,
-- jamais renvoyée par le navigateur dans un PUT de dessin. Pas de nouvelle table.
-- Expand (README des migrations, règle « defaut-volatil ») : colonne ajoutée sans défaut, défaut posé ensuite (seules
-- les nouvelles lignes le prennent, sans réécriture), lignes existantes remplies par un lot borné, puis non-nullité
-- imposée aux écritures par un CHECK NOT VALID. VALIDATE CONSTRAINT et SET NOT NULL viendront dans une migration
-- suivante, après vérification qu'aucune ligne n'est restée vide (préproduction : quelques centaines de Planches).
-- Retour arrière : l'image précédente ignore la colonne ; le défaut remplit les lignes qu'elle crée.
ALTER TABLE sandbox_planches ADD COLUMN IF NOT EXISTS incarnation uuid;
ALTER TABLE sandbox_planches ALTER COLUMN incarnation SET DEFAULT gen_random_uuid();
-- bd: reprise (lot borné à 50 000 Planches sans incarnation, idempotent : ne touche que les lignes encore vides)
UPDATE sandbox_planches SET incarnation = gen_random_uuid()
  WHERE (proprietaire_id, id) IN (SELECT proprietaire_id, id FROM sandbox_planches WHERE incarnation IS NULL LIMIT 50000);
ALTER TABLE sandbox_planches ADD CONSTRAINT sandbox_planches_incarnation_presente CHECK (incarnation IS NOT NULL) NOT VALID;
