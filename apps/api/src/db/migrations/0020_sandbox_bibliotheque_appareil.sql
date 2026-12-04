-- F21, lot 1 : la bibliothèque d'éléments accepte le genre « appareil » (appareil électrique : genre de l'appareil et
-- dimensions de sa plaque, lus par `lireElementBibliotheque`). Retour arrière : l'ancienne version de l'application ne lit
-- pas ces lignes (elle les ignore à la relecture) ; la contrainte élargie reste compatible.
ALTER TABLE public.sandbox_bibliotheque_elements
  DROP CONSTRAINT IF EXISTS sandbox_bibliotheque_elements_genre_check,
  ADD CONSTRAINT sandbox_bibliotheque_elements_genre_check
  CHECK (genre IN ('mur', 'fenetre', 'porte', 'porte-fenetre', 'ouverture', 'appareil')) NOT VALID;
