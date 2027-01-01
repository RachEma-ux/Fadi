-- Valide les règles posées NOT VALID par la 0179 (genres d'un contenu de projet) et la 0180 (remises Studio 05 vers un dossier).
-- VALIDATE ne bloque ni les lectures ni les écritures. Retour arrière : rien à défaire, les règles sont celles de ces deux migrations.
ALTER TABLE projets_contenus VALIDATE CONSTRAINT projets_contenus_genre_check;
ALTER TABLE studio05_remises VALIDATE CONSTRAINT studio05_remises_producteur_check;
ALTER TABLE studio05_remises VALIDATE CONSTRAINT studio05_remises_destination;
