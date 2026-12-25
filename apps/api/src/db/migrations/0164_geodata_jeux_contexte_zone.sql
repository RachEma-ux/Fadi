-- GEO-479 : un jeu de contexte peut être borné par une zone d'étude du compte. Le contour est copié dans le jeu à
-- l'enregistrement : si la zone change, est archivée ou supprimée, le jeu garde le contour enregistré et l'écran le dit.
-- `zone_id` devient NULL quand la zone est supprimée. Le contour et la zone sont
-- privés à l'espace du jeu, comme son centre : aucune autre table ne les reçoit, aucun journal ne les écrit.
--
-- Expand seul : colonnes facultatives sans défaut (aucune réécriture), contraintes NOT VALID (aucun parcours : toutes les
-- lignes existantes les respectent). La liste des origines est remplacée par une liste plus large. Effacement d'un compte
-- ou d'un espace : le contour part avec le jeu (clés en CASCADE de 0127).
-- Pas d'index sur zone_id : une zone est archivée, pas supprimée ligne à ligne ; 200 jeux au plus par espace.
-- Retour arrière : l'ancien code lit un jeu borné par une zone comme un carré de même centre et de même côté.
ALTER TABLE geodata_jeux_contexte
  ADD COLUMN contour geometry(Geometry, 4326),
  ADD COLUMN zone_id text;
ALTER TABLE geodata_jeux_contexte ADD CONSTRAINT geodata_jeux_contexte_zone_id_fk
  FOREIGN KEY (zone_id) REFERENCES geodata_zones (id) ON DELETE SET NULL NOT VALID;
ALTER TABLE geodata_jeux_contexte DROP CONSTRAINT geodata_jeux_contexte_origine_centre_ck;
ALTER TABLE geodata_jeux_contexte ADD CONSTRAINT geodata_jeux_contexte_origine_centre_ck
  CHECK (origine_centre IN ('site', 'vue', 'zone')) NOT VALID;
-- Une origine « zone » a toujours son contour, surfacique ; l'inverse n'est pas exigé (retour arrière ci-dessus).
ALTER TABLE geodata_jeux_contexte ADD CONSTRAINT geodata_jeux_contexte_origine_centre_contour_ck
  CHECK (origine_centre <> 'zone' OR contour IS NOT NULL) NOT VALID;
ALTER TABLE geodata_jeux_contexte ADD CONSTRAINT geodata_jeux_contexte_contour_ck
  CHECK (contour IS NULL OR (ST_Dimension(contour) = 2 AND NOT ST_IsEmpty(contour))) NOT VALID;
