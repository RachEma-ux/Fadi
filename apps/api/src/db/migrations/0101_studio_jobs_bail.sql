-- Compute Engine, lot B5-b (convergence des files serveur, fiche docs/workstreams/moteur-3d/ce-05/B5B-FILES-STUDIO-COURRIELS.md) :
-- les jobs Studio (C32) passent au modèle des exports du terrain (0040) — le job est réservé en transaction courte avec
-- un bail et un jeton, le calcul (recalcul exact compris) tourne hors transaction, l'issue est écrite par le seul
-- détenteur du bail ; un job « en-calcul » dont le bail est échu est repris (essai : échec « interrompu », sans relance).
--   tentatives      prises du job (0 pour les jobs écrits avant ce lot) ;
--   bail_expire_le  fin du bail de la prise en cours (NULL : aucune prise en cours) ;
--   bail_jeton      jeton de la prise en cours (seule l'instance qui le détient écrit l'issue) ;
--   request_id      identifiant de requête de l'enveloppe (rejeu idempotent d'un essai ; NULL pour les jobs d'avant).
-- Colonnes ajoutées avec un défaut constant (aucune réécriture de la table) ; aucune donnée reprise ; aucun index.
-- Retour arrière : l'image précédente ignore ces colonnes (expand pur) et n'écrit jamais « en-calcul » ; un job laissé
-- « en-calcul » par la nouvelle image reste lisible et sera repris au retour de la nouvelle image.

ALTER TABLE studio_jobs
  ADD COLUMN IF NOT EXISTS tentatives integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bail_expire_le timestamptz,
  ADD COLUMN IF NOT EXISTS bail_jeton text,
  ADD COLUMN IF NOT EXISTS request_id text;
