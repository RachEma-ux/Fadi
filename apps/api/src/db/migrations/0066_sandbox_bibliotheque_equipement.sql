-- F21.5 : profondeur et ports dans parametres JSONB, contrôlés par lireElementBibliotheque.
ALTER TABLE public.sandbox_bibliotheque_elements
  DROP CONSTRAINT IF EXISTS sandbox_bibliotheque_elements_genre_check,
  ADD CONSTRAINT sandbox_bibliotheque_elements_genre_check
  CHECK (genre IN ('mur', 'fenetre', 'porte', 'porte-fenetre', 'ouverture', 'appareil', 'equipement')) NOT VALID;
