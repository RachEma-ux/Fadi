# Écarts — altitude variable (cas 4, lot C1, étape 1c, deuxième partie)

Entrée : D4-F23-046 (un niveau existant dont l'arase n'est pas plane : zones relevées, plage d'altitude, raccord au
niveau neuf et épaisseur de reprise). Maquette `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-1c-etages-repetes.png`,
bloc du bas.

## Livré

- « Altitude variable » : Ctrl+Maj+Espace, Maj+B, A (icône `ripple`, barre du panneau Niveaux), sur le niveau choisi.
- Formulaire dans le panneau : zone (liste des zones du niveau, « Nouvelle zone… »), altitude relevée (calculée), nom de
  la zone, source du relevé, points mesurés (une ligne « x ; y ; z » par point, z relatif au ±0,00), raccord au niveau
  neuf, épaisseur de reprise (calculée). Chaque champ quitté ou validé par Entrée écrit un pas d'annulation ; rien n'est
  écrit si rien n'a changé.
- Modèle (`Niveau.arase` : zones `{ id, nom, source?, points }` et `raccord?`) : la plage relevée et la reprise
  (raccord − arase) sont calculées, jamais saisies ; sans point la plage est « non évaluée », sans raccord la reprise
  aussi. Une reprise négative (arase plus haute que le raccord) est montrée telle quelle.
- Colonne Brut : un niveau relevé montre sa plage (« +2,88 à +2,97 m ») et la mention « arase relevée ».
- Refus sans écriture : ligne de point illisible, plus de 500 points, nom vide, trop long ou déjà pris sur le niveau
  (casse ignorée), source de plus de 120 caractères, raccord illisible.

## Écarts déclarés

- Les points ne sont pas lus directement dans un nuage de points de la Planche : ils sont saisis ou collés depuis le
  relevé (l'aide du formulaire le dit).
- Pas de commande pour retirer une zone depuis le panneau (la fonction du modèle `retirerZoneArase` existe) ; Annuler
  retire la dernière zone posée.
- L'arase relevée ne déforme pas le plan de travail ni la coupe du niveau : elle est une donnée du niveau, lue dans le
  panneau.
