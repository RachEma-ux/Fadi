-- Contenus du projet (22 décembre 2026) : une Planche, une carte ou une présentation d'un compte rattachée à un projet.
-- Le lien seul est écrit : le contenu reste chez son auteur, et détacher ne supprime rien. `montre_le` vide = privé, vu
-- de son auteur seulement ; daté = montré aux membres du projet, en lecture. Le site de projet et l'étude économique
-- gardent leurs liens (`sites_liens`, `studio06_etudes.projet_id`). `cible` n'est pas une clé étrangère : le module
-- Carte ne connaît aucun projet, et un contenu supprimé par son auteur ne doit pas être retenu par ce lien.
-- `detache_le` : date à laquelle le propriétaire du projet a retiré un contenu montré ; la ligne reste pour le dire à
-- son auteur, qui la retire ou rattache de nouveau. Elle ne compte plus comme un contenu du projet.
-- Table ajoutée : l'ancien code l'ignore (retour arrière sans reprise).
CREATE TABLE IF NOT EXISTS projets_contenus (
  id text PRIMARY KEY,
  projet_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  auteur_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('planche', 'carte', 'presentation')),
  cible text NOT NULL CHECK (length(cible) BETWEEN 1 AND 200),
  rattache_le timestamptz NOT NULL DEFAULT now(),
  montre_le timestamptz,
  detache_le timestamptz,
  CONSTRAINT projets_contenus_uniq UNIQUE (projet_id, auteur_id, genre, cible)
);
CREATE INDEX IF NOT EXISTS projets_contenus_auteur_idx ON projets_contenus (auteur_id);
