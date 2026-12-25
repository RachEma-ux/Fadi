-- Répartition programmatique (étapes 06 et 07) : une surface de référence vidée est non évaluée (`NULL`), jamais 0.
-- Aucune ligne n'est réécrite : une surface déjà enregistrée, 0 compris, reste telle quelle.
-- Retour arrière : l'image précédente ne sait pas afficher un `NULL` écrit entre-temps. Avant de revenir à une version
-- antérieure à ce lot, contrôler `SELECT project_id FROM programme_repartitions WHERE base_area IS NULL`.
ALTER TABLE programme_repartitions ALTER COLUMN base_area DROP NOT NULL;
