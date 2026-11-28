# Écarts Fadi — baies hébergées dans les murs (cas 4 du catalogue des extensions, lot C1, étape 2)

Référence de l'outil Baie et du tableau des baies de l'Info entité d'un mur (fiches D4-F5-006 et D4-F5-038 du catalogue des
extensions, lot C1 du cas 4 « Noyau ou hôte » ; maquettes `c1-etape-2a-baie-pose.png` et `c1-etape-2b-baie-plan.png`,
validées par le maître d'ouvrage le 28 novembre 2026). SketchUp n'a pas d'outil Baie : l'outil est **déclaré** au catalogue
avec le statut `fadi`. Aucune dimension n'est fournie par Fadi, et aucune dimension minimale ni réglementaire n'est contrôlée.

## § 1 — Baie

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, B (famille Bâtiment du menu par familles). L'outil a aussi une icône et une entrée
  dans Outils.
- **Barre d'options** : genre (fenêtre, porte, porte-fenêtre, ouverture), largeur, hauteur, allège (m, « du niveau fini »),
  vantaux (1 ou 2). Une valeur non valable bloque la pose, avec son motif.
- **Étape** : « Cliquez dans un mur pour poser la baie, ou tapez la distance au bout le plus proche. » La baie suit le curseur
  le long du mur visé, centrée sous lui et gardée dans son segment, avec la cote aux deux bouts du mur.
- **Côté de poussée** : le côté du curseur par rapport à l'axe du mur. **Ctrl** frappé seul fait passer la main de gauche à
  droite.
- **Allège** : comptée depuis le niveau fini du niveau auquel le mur est rattaché. Un mur sans niveau, ou un niveau sans sol
  fini, la compte depuis le pied du mur, et l'Info entité le dit (écart validé le 28 novembre 2026).
- **Résultat** : le mur est reconstruit et percé de part en part, en un pas d'historique « Baie », puis sélectionné ; l'outil
  reste actif. Une porte posée au pied est creusée depuis le dessous du mur. Le mur reste un solide.
- **Refus, avec leur motif** : mur modifié à la main (jamais reconstruit), baie hors du mur ou à cheval sur un angle, baie
  qui en chevauche une autre, baie qui atteint ou dépasse la hauteur du mur, baie trop près d'un raccord pour tenir dans le
  mur construit.
- **La baie suit le mur** : un mur régénéré (raccord d'un mur voisin) garde ses baies.

## § 2 — Baies d'un mur (Info entité)

- Le tableau liste les baies du mur choisi : repère, genre, distance (du début de l'axe au bord de la baie), largeur, hauteur,
  allège, vantaux, ouverture (main et côté de poussée). Toute valeur modifiée reconstruit le mur en un pas d'annulation ; ✕
  retire la baie et rebouche le mur.
- Repères : P (porte), F (fenêtre), PF (porte-fenêtre), O (ouverture), numérotés sur tout le modèle.

## § 3 — Représentation en plan

- La porte et la porte-fenêtre portent leur battant et leur arc d'ouverture, la fenêtre ses vantaux, l'ouverture son trou seul.
- Ces tracés sont dérivés de la baie et dessinés au niveau fini, dans la vue et dans le plan vectoriel. Ils n'entrent pas dans
  la géométrie du mur.
