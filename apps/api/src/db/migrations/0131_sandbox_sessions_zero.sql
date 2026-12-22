-- Sessions de dessin : ±0,00 de la Planche de l'hôte à l'ouverture (altitude, système vertical, statut), rendu en lecture
-- seule aux participants. Figé pendant la session, comme chez l'hôte. Le ±0,00 ne porte aucune position, aucun nord, aucun site.
-- Colonne ajoutée sans défaut : NULL = session ouverte avant cette migration, « non transmis » (jamais 0) ; l'ancien
-- code l'ignore (retour arrière sans reprise).
ALTER TABLE sandbox_sessions_dessin ADD COLUMN IF NOT EXISTS zero jsonb;
-- Position annoncée à l'hôte avant l'ouverture (point de base, Emplacement, les deux). NULL = position non partagée :
-- rien à annoncer, hôte d'une version antérieure, ou session ouverte avant cette migration (refus par défaut).
ALTER TABLE sandbox_sessions_dessin ADD COLUMN IF NOT EXISTS position text
  CHECK (position IS NULL OR position IN ('point', 'emplacement', 'les-deux'));
