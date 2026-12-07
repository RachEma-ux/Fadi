-- D-GD-60 (SRC-3b). Cet index est posé hors transaction sur la table existante.
-- L'identifiant de couche reste la clé primaire. L'index permet aux révisions Bloc
-- d'épingler également la version et évite une réaffectation ultérieure de la couche.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS geodata_couches_id_version_uq ON geodata_couches (id, version_id);
