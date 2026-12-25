-- Compute Engine, lot B5-b (fiche docs/workstreams/moteur-3d/ce-05/B5B-FILES-STUDIO-COURRIELS.md) : la file des
-- courriels (C22) avait un bail sans jeton (échéance repoussée de 5 minutes) ; elle reçoit le jeton du modèle 0040 —
-- seule l'instance qui détient la prise écrit l'issue — et ses tentatives sont désormais comptées à la prise, si bien
-- qu'un envoi qui fait tomber le processus n'est plus repris sans fin (plafond MAX_ATTEMPTS existant).
--   bail_jeton  jeton de la prise en cours (NULL : aucune prise en cours).
-- Colonne ajoutée sans défaut (aucune réécriture de la table) ; aucune donnée reprise ; aucun index.
-- Retour arrière : l'image précédente ignore la colonne (expand pur) ; un message pris par la nouvelle image puis
-- repris par l'ancienne peut voir sa tentative comptée deux fois (une prise, un échec), au pire un abandon plus tôt.

ALTER TABLE admin.mail_outbox
  ADD COLUMN IF NOT EXISTS bail_jeton text;
