-- GDE-L05-R3 : la purge bornée sélectionne les verdicts par date d'expiration.
CREATE INDEX CONCURRENTLY IF NOT EXISTS geodata_exports_diagramme_expiration
  ON geodata_exports_diagramme (expire_le);
