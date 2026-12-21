-- P.118 bis (constat a) : une présentation publiée garde l'identifiant de la Planche d'où elle part, pour que la
-- suppression de cette Planche révoque ses liens. Colonne nullable sans défaut (les publications antérieures n'en ont
-- pas, sauf rattachement déduit plus bas) ; contrôle posé NOT VALID puis validé (verrou léger).
ALTER TABLE sandbox_presentations ADD COLUMN IF NOT EXISTS planche_id text;

ALTER TABLE sandbox_presentations
  ADD CONSTRAINT sandbox_presentations_planche_id_ck
  CHECK (planche_id IS NULL OR planche_id ~ '^[A-Za-z0-9_-]{1,64}$') NOT VALID;

ALTER TABLE sandbox_presentations
  VALIDATE CONSTRAINT sandbox_presentations_planche_id_ck;

-- Revue B (P.118 bis) : une publication antérieure est rattachée à sa Planche quand on peut le déduire sans ambiguïté,
-- c'est-à-dire quand une seule Planche du même compte porte le nom de la publication. Sinon elle reste sans planche_id
-- (la suppression d'une Planche révoque alors les liens de même nom si aucune autre Planche du compte ne le porte).
UPDATE sandbox_presentations s
   SET planche_id = (SELECT p.id FROM sandbox_planches p WHERE p.proprietaire_id = s.proprietaire_id AND p.nom = s.nom)
 WHERE s.planche_id IS NULL
   AND (SELECT count(*) FROM sandbox_planches p WHERE p.proprietaire_id = s.proprietaire_id AND p.nom = s.nom) = 1;
