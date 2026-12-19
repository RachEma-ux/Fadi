-- Compute Engine, lot B5 (convergence des files serveur ; constats B0e X2 et X3, docs/workstreams/moteur-3d/ce-00/) :
-- les exports du terrain passent au modèle des autres files (courriels C22, acquisitions C43) — réservation en
-- transaction courte avec un bail et un jeton, travail hors transaction, issue écrite par le seul détenteur du bail,
-- plafond de tentatives interrompues.
--   tentatives      prises de l'export (0 tant qu'il n'a jamais été pris) ;
--   bail_expire_le  fin du bail de la prise en cours (NULL : aucune prise en cours) ;
--   bail_jeton      jeton de la prise en cours (seule l'instance qui le détient écrit l'issue).
-- Colonnes ajoutées avec un défaut constant (aucune réécriture de la table) ; aucune donnée reprise.
-- Retour arrière : l'image précédente ignore ces colonnes (expand pur) ; un export pris par la nouvelle image et laissé
-- « en attente » est repris par l'ancienne comme avant.

ALTER TABLE geodata_terrain_exports
  ADD COLUMN IF NOT EXISTS tentatives integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bail_expire_le timestamptz,
  ADD COLUMN IF NOT EXISTS bail_jeton text;
