-- Partage d'un contenu du projet avec des membres choisis (GEO-604, 25 décembre 2026). `projets_contenus.montre_le` montre
-- à tous les membres ; une ligne d'ici montre à un seul compte. Un seul droit aujourd'hui : lire.
-- L'accès n'est valable que si le lien n'est pas détaché et si les deux comptes participent encore au projet, sans
-- interruption depuis `accorde_le` : ces conditions sont relues à chaque lecture (`lib/projet-contenus/depot.ts`).
-- Détacher le contenu ou supprimer un compte efface la ligne. Table ajoutée : l'ancien code l'ignore.
CREATE TABLE IF NOT EXISTS projets_contenus_acces (
  contenu_id text NOT NULL REFERENCES projets_contenus (id) ON DELETE CASCADE,
  compte_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  droit text NOT NULL DEFAULT 'lire' CHECK (droit IN ('lire')),
  accorde_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contenu_id, compte_id)
);
CREATE INDEX IF NOT EXISTS projets_contenus_acces_compte_idx ON projets_contenus_acces (compte_id);
