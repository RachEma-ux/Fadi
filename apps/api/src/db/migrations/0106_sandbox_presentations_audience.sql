-- Lot A17 (publication interactive, « privé par défaut ») : audience d'un lien publié.
-- `moi` : le propriétaire seul ; `organisations` : aussi les membres actifs connectés des organisations actives dont le
-- propriétaire est membre actif (comportement de toutes les publications émises avant A17).
-- Les lignes existantes reçoivent `organisations` par le défaut constant de l'ajout (aucune réécriture, aucun UPDATE :
-- D-A17-1, leurs liens déjà transmis restent ouverts) ; les nouvelles reçoivent `moi`.
-- `audience_choisie_le` : moment où l'audience a été choisie (publication ou changement) ; NULL = audience reprise des
-- publications antérieures, signalée comme telle au propriétaire. Pas de défaut (l'application l'écrit).
-- Retour arrière : le code précédent ignore la colonne (il lit toujours par organisation) ; la colonne peut rester.
ALTER TABLE sandbox_presentations
  ADD COLUMN audience text NOT NULL DEFAULT 'organisations';

ALTER TABLE sandbox_presentations
  ALTER COLUMN audience SET DEFAULT 'moi';

ALTER TABLE sandbox_presentations
  ADD CONSTRAINT sandbox_presentations_audience_ck
  CHECK (audience IN ('moi', 'organisations')) NOT VALID;

-- VALIDATE dans la même migration, accepté : la table est petite (au plus 50 publications actives par compte) et
-- toutes ses lignes valent 'organisations' par le défaut constant de l'ajout, donc le parcours de validation est bref
-- et ne peut pas échouer.
ALTER TABLE sandbox_presentations
  VALIDATE CONSTRAINT sandbox_presentations_audience_ck;

ALTER TABLE sandbox_presentations
  ADD COLUMN audience_choisie_le timestamptz;
