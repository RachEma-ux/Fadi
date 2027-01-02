-- Remises d'une publication Studio 05 à un dossier (0180) : une seule remise vivante par publication et par dossier, et la lecture
-- des remises d'un dossier. Posés sans bloquer les écritures ; aucune remise vers un dossier n'existe avant la 0180.
-- Retour arrière : DROP INDEX CONCURRENTLY.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS studio05_remises_dossier_uq ON studio05_remises (dossier_id, publication_id) WHERE producteur = '04' AND retiree_le IS NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS studio05_remises_dossier_idx ON studio05_remises (dossier_id) WHERE producteur = '04';
