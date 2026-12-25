-- F9-012 : source et statut de l'altitude d'un emplacement enregistré dans GeoData, saisis par la personne.
-- NULL = non précisé : un emplacement enregistré avant cette migration n'est ni « déclaré » ni « estimé », rien n'est
-- supposé. L'altitude elle-même ne change pas.
--
-- Nord vrai laissé vide : NULL (« non précisé »), et plus zéro. Les lignes existantes gardent leur valeur : un zéro déjà
-- enregistré peut venir d'une saisie ou d'un champ vide, rien ne permet de le dire.
--
-- Expand seul : colonnes facultatives sans défaut (aucune réécriture), contraintes NOT VALID (toutes les lignes existantes
-- sont NULL et les respectent). Effacement d'un compte ou d'un espace : la ligne part avec son espace (CASCADE).
-- Retour arrière : l'ancien code ignore les deux colonnes.
ALTER TABLE geodata_emplacements ALTER COLUMN nord DROP NOT NULL;
ALTER TABLE geodata_emplacements ADD COLUMN altitude_source text;
ALTER TABLE geodata_emplacements ADD COLUMN altitude_statut text;
ALTER TABLE geodata_emplacements ADD CONSTRAINT geodata_emplacements_altitude_source_ck
  CHECK (altitude_source IS NULL OR (altitude IS NOT NULL AND length(btrim(altitude_source)) BETWEEN 1 AND 300)) NOT VALID;
ALTER TABLE geodata_emplacements ADD CONSTRAINT geodata_emplacements_altitude_statut_ck
  CHECK (altitude_statut IS NULL OR (altitude IS NOT NULL AND altitude_statut IN ('declaree', 'estimee'))) NOT VALID;
