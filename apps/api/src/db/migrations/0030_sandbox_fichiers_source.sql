-- F17, lot 6 (validation n° 104 du 5 décembre 2026, délégation du maître d'ouvrage) : la source d'un fichier de
-- données archivé, saisie par l'utilisateur, est rangée avec lui (obligatoire pour les fichiers météo EPW de la Planche,
-- identifiant réservé `planche-meteo`, contrôlée par l'API). Expand seul : colonne facultative, sans défaut ; l'ancien
-- code l'ignore. Retour arrière : aucun (la colonne reste vide pour les fichiers archivés sans source).
ALTER TABLE public.sandbox_fichiers_extensions
  ADD COLUMN IF NOT EXISTS source text;
