-- P.118 bis (constat a) : une présentation publiée garde l'identifiant de la Planche d'où elle part, pour que la
-- suppression de cette Planche révoque ses liens. Colonne nullable sans défaut (les publications antérieures n'en ont
-- pas, sauf rattachement déduit plus bas) ; contrôle posé NOT VALID puis validé (verrou léger).
ALTER TABLE sandbox_presentations ADD COLUMN IF NOT EXISTS planche_id text;

ALTER TABLE sandbox_presentations
  ADD CONSTRAINT sandbox_presentations_planche_id_ck
  CHECK (planche_id IS NULL OR planche_id ~ '^[A-Za-z0-9_-]{1,64}$') NOT VALID;

ALTER TABLE sandbox_presentations
  VALIDATE CONSTRAINT sandbox_presentations_planche_id_ck;

-- Arbitrage du coordinateur (revue B, P.118 bis) : Planches retirées du compte (du serveur, ou de ce navigateur pour une
-- Planche jamais envoyée). Une publication qui part d'une Planche retirée et absente du serveur est refusée, même à la
-- version 0 : le retrait et la publication passent sous le même verrou du compte, dans un ordre ou dans l'autre.
CREATE TABLE IF NOT EXISTS sandbox_planches_retirees (
  proprietaire_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  planche_id text NOT NULL CHECK (planche_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  retire_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proprietaire_id, planche_id)
);

-- Rattachement des publications antérieures (arbitrage du coordinateur) : seulement quand le nom de la publication est
-- exactement celui d'une seule Planche du compte. Sinon la provenance reste « non évaluée » (planche_id vide) : rien
-- n'est révoqué d'office, l'administrateur voit ces liens et les révoque un à un.
-- bd: reprise (lots bornés à 5 000 publications non rattachées, répétés jusqu'à épuisement ; idempotent : ne touche que
-- les lignes sans planche_id ; une ligne non rattachable est écartée par son jeton, sans être relue).
DO $$
DECLARE
  dernier text := '';
  lot text[];
BEGIN
  LOOP
    SELECT array_agg(jeton ORDER BY jeton) INTO lot FROM (
      SELECT jeton FROM sandbox_presentations WHERE planche_id IS NULL AND jeton > dernier ORDER BY jeton LIMIT 5000
    ) l;
    EXIT WHEN lot IS NULL;
    UPDATE sandbox_presentations s
       SET planche_id = (SELECT p.id FROM sandbox_planches p WHERE p.proprietaire_id = s.proprietaire_id AND p.nom = s.nom)
     WHERE s.jeton = ANY (lot)
       AND (SELECT count(*) FROM sandbox_planches p WHERE p.proprietaire_id = s.proprietaire_id AND p.nom = s.nom) = 1;
    dernier := lot[array_length(lot, 1)];
  END LOOP;
END $$;
