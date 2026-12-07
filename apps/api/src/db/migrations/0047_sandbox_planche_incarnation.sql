-- F23.R : l'identité d'une incarnation est attribuée par PostgreSQL à la création,
-- jamais renvoyée par le navigateur dans un PUT de dessin. Pas de nouvelle table.
-- Expand court (README des migrations, règle « defaut-volatil ») : colonne ajoutée sans défaut, puis défaut posé (seules
-- les nouvelles lignes le prennent, sans réécriture). Deux changements de catalogue : le verrou ACCESS EXCLUSIVE n'est
-- tenu que quelques millisecondes, quelle que soit la taille de la table. La reprise des lignes existantes et la
-- non-nullité imposée aux écritures sont dans 0050 et 0051, transactions séparées (réserve de Dot sur #767, #692 7479354313) :
-- pendant la reprise, l'ancienne image continue de lire sans attendre.
-- Retour arrière : l'image précédente ignore la colonne ; le défaut remplit les lignes qu'elle crée.
ALTER TABLE sandbox_planches ADD COLUMN IF NOT EXISTS incarnation uuid;
ALTER TABLE sandbox_planches ALTER COLUMN incarnation SET DEFAULT gen_random_uuid();
