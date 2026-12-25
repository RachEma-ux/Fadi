-- Studio 06 · révisions : provenance d'une révision créée en repartant d'une révision antérieure.
-- `reprise_de` : numéro de la révision reprise, ou NULL pour une révision enregistrée depuis l'éditeur. Écrite une
-- seule fois à l'insertion : le déclencheur studio06_version_immuable (0103) refuse toute modification ensuite.
-- Expand seul : l'ancien code n'écrit pas la colonne (NULL) et ne la lit pas. Retour arrière : la colonne reste
-- inutilisée ; sa suppression passerait par une contraction dans une Release ultérieure.
ALTER TABLE studio06_etudes_versions ADD COLUMN reprise_de integer;

-- Toutes les lignes existantes valent NULL ; la contrainte s'applique aux nouvelles lignes dès maintenant et se
-- valide hors pic (npm run db:validate-constraints).
ALTER TABLE studio06_etudes_versions
  ADD CONSTRAINT studio06_etudes_versions_reprise_de_ck CHECK (reprise_de IS NULL OR (reprise_de >= 1 AND reprise_de < revision)) NOT VALID;
