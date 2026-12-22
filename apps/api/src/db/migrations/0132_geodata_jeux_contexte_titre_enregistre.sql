-- T12-7 : nom de chaque couche d'un jeu de contexte, tel que le compte le lisait au moment de l'enregistrement.
-- Il n'est rendu que pour une couche vraiment retirée (plus aucune version publiée de cette couche) : une couche qui
-- existe encore mais que le lecteur ne peut plus lire reste « non lisible », sans nom. NULL pour les jeux enregistrés
-- avant cette migration (nom non conservé, rien n'est reconstitué). Aucun journal n'écrit ce nom.
--
-- Expand seul : colonne facultative sans défaut (aucune réécriture), contrainte NOT VALID (aucun parcours des lignes ;
-- toutes les lignes existantes sont NULL et la respectent). Effacement d'un compte ou d'un espace : la ligne part avec
-- son jeu (clés en CASCADE de 0127), le nom avec elle. Retour arrière : l'ancien code ignore la colonne.
ALTER TABLE geodata_jeux_contexte_couches ADD COLUMN titre_enregistre text;
ALTER TABLE geodata_jeux_contexte_couches ADD CONSTRAINT geodata_jeux_contexte_couches_titre_enregistre_ck
  CHECK (titre_enregistre IS NULL OR length(btrim(titre_enregistre)) BETWEEN 1 AND 200) NOT VALID;
