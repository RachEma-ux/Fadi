# F10.4 · grille de cotes de niveau associée aux faces

Suite de F10.3. Source : décision F10 du 29 novembre 2026 à 19 h 17 et feuille de route F10 dans `analyses/capitalisation/hq/00-Pilotage/{DECISIONS,TACHES}.md`. La porte « Mise en page » → N et le panneau Info entité du plan de coupe appellent la même commande. Aucun changement de C2 ni de la grille d'altitudes du terrain.

Créer d'abord les faces sur le plan. Avec le plan sélectionné, régler le pas de la grille en mètres et la poser. Chaque cote est une cote native de niveau au **±0,00 du projet**, associée à la face échantillonnée. Le centre des cellules est testé dans le périmètre et hors des trous. Le repère de chaque face est utilisé, y compris vertical ou incliné. La grille ne transforme pas une cote locale en altitude géodésique et ne remplace pas les cotes manuelles.

En lançant une seconde grille, seules les cotes de l'ancienne grille du même groupe sont remplacées. **Actualiser les faces** régénère aussi la grille à son pas enregistré en un pas d'annulation. Si la grille ne peut plus être reconstruite sans erreur, le groupe et les cotes précédentes sont conservés, avec un refus explicite. Limite : 4 000 cellules par face et 4 000 cotes par grille. Consulter les refus si le pas est trop fin, si aucune cellule ne tombe sur les faces ou si leur source a disparu.

Recette : boîte 4 × 3 m et plan à 1 m, pas de 1 m → douze cotes +1 m. Déplacer puis actualiser à 2 m : douze cotes à +2 m, même groupe, anciennes cotes automatiques absentes, cotes manuelles intactes. Annuler en un pas et rouvrir. Répéter avec une face trouée, puis une face verticale et un pas trop fin. Le test de géométrie, les libellés, la commande N, le registre et la recette navigateur sont distincts.
