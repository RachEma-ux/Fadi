-- F23.R : non-nullité de l'incarnation imposée aux écritures, après la reprise de 0050 (transaction séparée, verrou bref,
-- sans parcours : NOT VALID). Toute ligne existante a déjà son incarnation (garde de 0050). VALIDATE CONSTRAINT et
-- SET NOT NULL viendront dans une migration suivante.
ALTER TABLE sandbox_planches ADD CONSTRAINT sandbox_planches_incarnation_presente CHECK (incarnation IS NOT NULL) NOT VALID;
