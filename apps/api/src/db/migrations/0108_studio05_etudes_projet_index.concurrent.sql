-- V02-S2 : index des études rattachées à un projet, posé sans bloquer les écritures (colonne ajoutée par 0107).
CREATE INDEX CONCURRENTLY IF NOT EXISTS studio05_etudes_projet_idx ON studio05_etudes(project_id) WHERE project_id IS NOT NULL;
