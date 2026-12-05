# Écarts Fadi — réseaux électriques (famille F21, lots 0 et 1)

Référence des commandes, de l'outil et du panneau « Réseaux électriques » (famille F21 « Réseaux techniques », maquettes
`analyses/familles/F21-Reseaux/maquettes/f21-lot0*.png` et `f21-lot1*.png`, point 42 validé par le maître d'ouvrage le
29 novembre 2026). SketchUp n'a pas d'outil d'appareillage électrique : l'outil est **déclaré** au catalogue avec le
statut `fadi`. Fadi ne fournit **aucune** hauteur de pose, aucun entraxe, aucune section ni aucune norme : tout est
saisi, lu au clic, ou lu sur un élément de bibliothèque sourcé (dimensions de la plaque seulement).

## § 0 — Circuits (lot 0)

- Commande « Nomenclature électrique » : Ctrl+Maj+Espace, Maj+B, Maj+O. Panneau à trois onglets : Circuits, Appareils,
  Nomenclature. Un circuit porte un nom, un tableau et un câble **saisis** ; longueur « non évaluée » tant qu'aucun câble
  n'est tracé (lot 2).

## § 1 — Poser un appareil électrique (lot 1a)

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, Maj+E (famille Bâtiment, règle des portes 21a). L'outil ouvre le panneau sur
  l'onglet Appareils : appareil (genre seul, symbole conventionnel, ou élément de la bibliothèque, genre « appareil »),
  circuit, repère (numéroté seul par genre : P, S, PL, L, T, B ; modifiable).
- **Survol** : l'appareil suit le curseur sur la face du mur visée ; cotes en aperçu : hauteur depuis le **sol fini** du
  niveau du mur (sinon depuis la dalle brute, au pied du mur, dit) et distance à l'**angle** de référence (bout de la face, nu du mur,
  raccords compris). **Clic** : fixe la place. **Mesures** : « hauteur ; distance à l'angle ». **Tab** : angle gauche ou
  droit (vu de face). **Poser** (panneau) ou Entrée sur un champ Mesures vide : un pas d'historique.
- Refus motivés : hors de la face ou à cheval sur l'angle, hors de la hauteur du mur, repère déjà pris, circuit absent.
- **Suivi** : la place est relue sur le mur (abscisse le long de l'axe, face, hauteur) ; un mur déplacé l'emporte ; un mur
  scindé, joint, prolongé ou raccourci la reporte sur le mur qui porte le même point de face. Un support disparu est
  signalé dans le panneau, jamais deviné.
- **Symbole** : plaque ou rond aux dimensions de l'élément de bibliothèque ; sans élément, symbole conventionnel à une
  taille de dessin fixe (0,12 m, constante d'affichage, jamais une dimension de projet), repère affiché à côté. Un
  appareil dont la balise Électricité est masquée n'est pas dessiné.

## § 2 — Trame de luminaires (lot 1b)

- **Commande** : Ctrl+Maj+Espace, Maj+B, Maj+G. Clic sur le sol d'un local ; trame « nx × ny » ou entraxe (m),
  centrée ou depuis un bord avec un recul saisi ; hauteur sous le plafond (hauteur du local déclarée ou mesurée, sinon
  hauteur d'étage, dite) moins une retombée saisie. La grille est tracée dans la boîte du local puis **bornée par son
  contour** : les points hors du local (local en L, trémie) sont retirés et comptés. Sans plafond ni hauteur d'étage, la
  pose est refusée. Le champ Mesures prend « 3x2 » ou un entraxe « 1,70 ». Aperçu bleu dans la vue ; « Poser » pose toute la trame en un pas (repères L1, L2…).
- Bornes de forme (choix Fadi, pas une règle d'éclairage) : 50 luminaires par direction, 400 au total.
