-- Studio 05, Comparer : valide le contrôle posé NOT VALID par la 0190, à part pour ne lire la table qu'une fois la règle en place.
-- VALIDATE ne bloque ni les lectures ni les écritures. Retour arrière : rien à défaire, la règle est celle de la 0190.
ALTER TABLE studio05_resultats VALIDATE CONSTRAINT studio05_resultats_methode_ck;
