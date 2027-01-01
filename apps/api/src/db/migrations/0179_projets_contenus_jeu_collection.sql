-- Deux genres de plus dans les contenus d'un projet (25 décembre 2026) : un jeu de contexte et une collection de cartes.
-- Contrainte élargie seulement : aucune ligne n'est changée, l'ancien code n'écrit pas ces genres.
-- Posée NOT VALID, validée par la 0200.
ALTER TABLE projets_contenus DROP CONSTRAINT IF EXISTS projets_contenus_genre_check;
ALTER TABLE projets_contenus ADD CONSTRAINT projets_contenus_genre_check
  CHECK (genre IN ('planche', 'carte', 'presentation', 'jeu', 'collection')) NOT VALID;
