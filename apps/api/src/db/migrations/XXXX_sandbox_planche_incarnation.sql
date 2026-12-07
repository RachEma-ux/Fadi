-- F23.R : l'identité d'une incarnation est attribuée par PostgreSQL à la création,
-- jamais renvoyée par le navigateur dans un PUT de dessin. Pas de nouvelle table.
ALTER TABLE sandbox_planches
  ADD COLUMN IF NOT EXISTS incarnation uuid NOT NULL DEFAULT gen_random_uuid();
