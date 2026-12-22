-- P.118 bis (constat a) : une présentation publiée garde l'identifiant de la Planche d'où elle part, pour que la
-- suppression de cette Planche révoque ses liens. Colonne nullable sans défaut : les publications antérieures n'en ont
-- pas et n'en reçoivent aucune (voir la fin de ce fichier). Le contrôle est posé NOT VALID ici ; sa validation est dans
-- la migration 0124, dans sa propre transaction (revue de B, P3) : le verrou fort de l'ALTER n'est pas tenu pendant le
-- parcours de validation.
ALTER TABLE sandbox_presentations ADD COLUMN IF NOT EXISTS planche_id text;

ALTER TABLE sandbox_presentations
  ADD CONSTRAINT sandbox_presentations_planche_id_ck
  CHECK (planche_id IS NULL OR planche_id ~ '^[A-Za-z0-9_-]{1,64}$') NOT VALID;

-- Arbitrage du coordinateur (revue B, P.118 bis) : Planches retirées du compte (du serveur, ou de ce navigateur pour une
-- Planche jamais envoyée). Une publication qui part d'une Planche retirée et absente du serveur est refusée, même à la
-- version 0 : le retrait et la publication passent sous le même verrou du compte, dans un ordre ou dans l'autre.
CREATE TABLE IF NOT EXISTS sandbox_planches_retirees (
  proprietaire_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  planche_id text NOT NULL CHECK (planche_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  retire_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proprietaire_id, planche_id)
);

-- Publications antérieures (arbitrage du coordinateur, revue B) : aucun rattachement déduit. Seul l'identifiant de la
-- Planche, donné à la publication, fait foi ; le titre est un champ libre et ne prouve pas la provenance. Les liens
-- antérieurs restent donc sans planche_id (« provenance non évaluée ») : rien n'est révoqué d'office, l'administrateur
-- les voit et les révoque un à un. Aucune écriture de données dans cette migration.
