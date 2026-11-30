# Écarts Fadi — scinder et joindre des murs (cas 4 du catalogue des extensions, lot C1, suite point 3)

Référence des panneaux « Scinder le mur » et « Joindre les murs », du bouton « Scinder… » d'Info entité et de la rubrique
« Cotes à réparer » de Contrôle et nettoyage (fiche D4-F5-073 du catalogue des extensions ; maquettes
`c1-suite-3a-scinder.png` et `c1-suite-3b-joindre.png`, accordées par le maître d'ouvrage le 29 novembre 2026 — point 17 —
avec 17a, coupe dans une baie refusée, et 17c, cotes à réparer listées dans Contrôle et nettoyage).

## § 1 — Scinder le mur

- **Commande** : Ctrl+Maj+Espace, Maj+B, K (famille Bâtiment du menu par familles ; icône et entrée dans Outils, panneau du
  même nom) ; aussi « Scinder… » sur la ligne Longueur d'Info entité d'un mur. Un seul mur sélectionné.
- **Point de coupe** : distance tapée depuis le début du tracé (départ : le milieu du mur), ou point cliqué dans le dessin,
  projeté sur l'axe (à une épaisseur de l'axe au plus).
- **Aperçu** : les deux moitiés (longueur, baies), ce qui est gardé et le nombre de cotes à réparer, calculés sur le modèle
  courant sans rien enregistrer. Scinder fait un seul pas d'historique.
- **Gardé** : épaisseur, couches, type, hauteur, côté de référence, niveau, repère, matière et balise sur les deux moitiés ;
  le nom reste à la première ; chaque baie va à la moitié qui la contient, à sa place exacte ; raccords recalculés.
- **Refus dits** : coupe dans une baie ou à moins de 0,01 m de son bord (17a), coupe à moins de 0,01 m d'un bout, mur fermé,
  mur modifié à la main ou verrouillé.

## § 2 — Joindre les murs

- **Commande** : Ctrl+Maj+Espace, Maj+B, J ; deux murs sélectionnés, le premier choisi est celui qui change.
- **Alignés** (sur la même droite, sans recouvrement) et de mêmes épaisseur, couches, type, hauteur et côté de référence :
  un seul mur, l'écart éventuel comblé, les baies du second reportées à leur place (un second tracé en sens contraire est
  retourné : baie à sa place, côté de poussée inversé, même ouvrant).
- **Sinon** : l'extrémité du premier la plus proche est prolongée ou raccourcie jusqu'à l'axe du second (L à son bout,
  T ailleurs) ; ses baies gardent leur place (décalées si le début bouge).
- **Refus dits** : parallèles non alignés, alignés mais différents, recouvrement, prolongement qui ne rencontre pas l'axe du
  second, baie coupée par le raccourcissement, mur fermé, altitudes différentes, mur modifié à la main.

## § 3 — Cotes à réparer

- Une cote associée dont un sommet a disparu (mur scindé, joint, déplacé ou reconstruit) est comptée dans la nouvelle
  rubrique « Cotes à réparer » de la section bâtiment de Contrôle et nettoyage (Maj+F8), sélectionnable et parcourue comme
  les autres ; elle reste dessinée à sa dernière position, jamais déplacée en silence. Le panneau et la note de l'opération
  donnent le nombre de cotes rendues orphelines par le geste.

## § 4 — Écarts déclarés

1. **Aperçu en bleu sur le dessin** (maquettes 3a et 3b : moitié et prolongement surlignés, cotes et repères dessinés) : non
   livré ; l'aperçu est dans le panneau (longueurs, baies, geste), le mur reste sélectionné.
2. **Croix** (maquette 3b, « L, T, croix ») : Joindre amène une extrémité sur l'axe (L ou T) ; il ne prolonge pas au-delà
   de l'axe pour former une croix.
3. **Axe du second mur** : l'extrémité doit rencontrer un segment du second mur ; un prolongement qui passerait à côté de
   son tracé est refusé (le second mur n'est jamais allongé).
4. **Cotes à réparer** : toute cote orpheline de la Planche est listée, pas seulement celles appuyées sur un mur.
5. **Mur fermé** (une boucle) : ni scindé, ni joint.
