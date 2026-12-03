# Écarts déclarés — Alléger à l'import (F15 Import/export, lot 2)

Maquettes validées par Roch (point 46, 29.11.2026, « Ok 45 à 50 continue ») :
`analyses/familles/F15-Import-export/lot-2-alleger/maquette-f15-2a-case-decochee.png` et `…-2b-alleger.png`.
S'appuie sur « Réduire le maillage » du cas 4 (`maillage-reduction.ts`, Maj+I, R), sans le doubler : F15 garde
l'allègement à l'import, F06 et le cas 4 la réduction d'un objet déjà posé.

## Ce qui est livré
- Formats des fabricants (Ctrl+Maj+Espace, N) : case « Alléger à l'import », décochée par défaut (texte : l'objet sera
  posé tel quel). Cochée : « Garder N % des faces » (réglette de 5 à 100 %, pas de 5, 25 % par défaut), « Écart admis »
  en mm (5 mm par défaut), bilan « Triangles de … à … », « Écart mesuré x mm (sous y mm) », « Bords et arêtes vives :
  gardés », note sur l'original non gardé et la commande Maj+I, R. Aucun nouveau raccourci.
- Modèle (`packages/sandbox-planche-model/src/alleger-import.ts`) : `allegerScene` réduit chaque objet de la scène
  construite par `apercuReductionContenu` (arêtes vives à 30°, comme au cas 4). Si la part visée dépasse l'écart admis,
  la réduction s'arrête avant : la plus petite part qui tient sous l'écart est cherchée par dichotomie (6 essais) ; si
  rien ne tient, l'objet est posé tel quel. Un composant est réduit une fois pour toutes ses poses.
- Le bilan est calculé dans le travailleur d'import, hors du fil principal, à chaque changement de réglage ; l'import
  pose la scène déjà calculée (pas de second calcul), en un seul pas d'annulation. La note de fin donne le bilan, et
  les objets moins allégés ou posés tels quels.

## Écarts
- Le bilan de la maquette affichait « 14 400 → 3 600 » : la flèche est un caractère Unicode refusé par le contrôle des
  pictogrammes ; le texte devient « de 14 400 à 3 600 ».
- Un écart admis nul ne réduit rien (aucune réduction ne tient) : l'objet est posé tel quel, sans calcul.
- Les objets à plusieurs matières sur leurs faces ou peints au verso sont posés tels quels (refus « matières » du
  module du cas 4) ; les objets importés portent leur matière sur l'objet, ce cas reste rare.
- Le premier calcul d'un gros fichier peut prendre quelques secondes (« Calcul de l'allègement… ») ; la Planche reste
  utilisable.
