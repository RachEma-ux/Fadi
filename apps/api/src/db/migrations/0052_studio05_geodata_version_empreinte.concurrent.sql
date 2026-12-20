-- Studio 05 (ASP-L02) : index unique (id, empreinte) sur la table existante geodata_versions,
-- exigé par la clé étrangère différée de studio05_etudes_sources (0053). Posé sans bloquer
-- les écritures du registre GeoData.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS studio05_geodata_version_empreinte_idx ON geodata_versions (id, empreinte);
