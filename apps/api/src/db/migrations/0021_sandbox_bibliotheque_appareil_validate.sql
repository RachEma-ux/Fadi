-- F21, lot 1 : valider la contrainte élargie sans prolonger le verrou de la migration qui l'a posée.
ALTER TABLE public.sandbox_bibliotheque_elements
  VALIDATE CONSTRAINT sandbox_bibliotheque_elements_genre_check;
