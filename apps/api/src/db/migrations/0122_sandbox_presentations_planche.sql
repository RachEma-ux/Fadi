-- P.118 bis (constat a) : une présentation publiée garde l'identifiant de la Planche d'où elle part, pour que la
-- suppression de cette Planche révoque ses liens. Colonne nullable sans défaut (les publications antérieures n'en ont
-- pas : elles restent révocables une à une) ; contrôle posé NOT VALID puis validé (verrou léger).
ALTER TABLE sandbox_presentations ADD COLUMN IF NOT EXISTS planche_id text;

ALTER TABLE sandbox_presentations
  ADD CONSTRAINT sandbox_presentations_planche_id_ck
  CHECK (planche_id IS NULL OR planche_id ~ '^[A-Za-z0-9_-]{1,64}$') NOT VALID;

ALTER TABLE sandbox_presentations
  VALIDATE CONSTRAINT sandbox_presentations_planche_id_ck;
