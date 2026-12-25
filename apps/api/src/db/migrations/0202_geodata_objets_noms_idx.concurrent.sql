-- Recherche d'un lieu par son nom : index de trigrammes sur les noms comparés (colonne de 0198), sans bloquer les écritures.
-- Retour arrière : DROP INDEX CONCURRENTLY IF EXISTS geodata_objets_noms_idx ; mêmes lieux trouvés, plus lentement.
CREATE INDEX CONCURRENTLY IF NOT EXISTS geodata_objets_noms_idx ON geodata_objets USING gin (noms_compares gin_trgm_ops);
ANALYZE geodata_objets;
