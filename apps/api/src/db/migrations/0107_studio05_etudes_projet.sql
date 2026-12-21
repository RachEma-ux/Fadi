-- V02-S2. Le lien appartient à l'étude personnelle, jamais à une version ou à un droit.
ALTER TABLE studio05_etudes
  ADD COLUMN project_id text REFERENCES projects(id) ON DELETE SET NULL;
-- L'index du rattachement est posé sans bloquer les écritures par 0108_studio05_etudes_projet_index.concurrent.sql.
