# Écarts Fadi — escaliers droits (cas 4 du catalogue des extensions, lot C1, étape 4c)

Référence de l'outil Escalier et de l'Info entité d'un escalier (fiche D4-F5-053 du catalogue des extensions, lot C1 du
cas 4 « Noyau ou hôte » ; maquette `c1-etape-4c-escalier.png`, validée par le maître d'ouvrage le 29 novembre 2026 : escalier
droit seul). L'escalier est un objet de la Planche, recopié de l'escalier de l'Atelier (pied et arrivée de la volée,
largeur, contremarches, paillasse, niveaux de départ et d'arrivée) : la Planche ne lit pas le modèle de l'Atelier. SketchUp
n'a pas d'outil Escalier : l'outil est **déclaré** au catalogue avec le statut `fadi`. Aucune règle de confort ni
d'accessibilité n'est appliquée (pas de « 2h + g » imposé).

## § 1 — Escalier

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, I (famille Bâtiment du menu par familles). L'outil a aussi une icône et une entrée
  dans Outils (barre Volumes, Créer).
- **Barre d'options** : niveau de départ, niveau d'arrivée, largeur (m), marches (nombre de contremarches), paillasse (m),
  type « Droit » (seul type repris). Une valeur non valable bloque la pose, avec son motif.
- **Étapes** : « Cliquez le pied de la volée, puis son arrivée. » ; après le pied, une longueur tapée place l'arrivée dans
  la direction du curseur.
- **Hauteur à franchir** : lue entre le niveau fini de départ et le niveau fini d'arrivée (altitude brute + sol fini). Un
  niveau sans sol fini : hauteur « non évaluée », l'escalier n'est pas posé.
- **Calculs affichés** : hauteur de contremarche = hauteur ÷ contremarches ; giron = longueur de la volée ÷ marches (une
  marche de moins que de contremarches).
- **Volée** : profil en dents de scie sur une paillasse d'épaisseur mesurée perpendiculairement à la pente, extrudé de la
  largeur, centré sur la ligne de foulée ; la dernière contremarche est le nez de la dalle d'arrivée. Posée en un pas
  « Escalier », rattachée au niveau de départ, sélectionnée ; l'outil reste actif.

## § 2 — Info entité

- Départ → arrivée, hauteur à franchir (niveaux finis), contremarches (modifiables) et leur hauteur, giron, largeur
  (modifiable), paillasse (modifiable). Toute modification reconstruit l'escalier sous le même identifiant, en un pas.
- **Trémie dans la dalle d'arrivée** : proposée (empreinte de la volée) quand une dalle du niveau d'arrivée couvre la
  volée ; percée seulement sur « Percer », en un pas ; elle reste ensuite une trémie ordinaire de la dalle (étape 4a).

## § 3 — Écarts déclarés par rapport à la maquette

- **Représentation en plan** : la ligne de foulée et la coupe de la volée à la hauteur de plan ne sont pas tracées dans
  cette étape ; la volée apparaît en plan comme tout volume de la Planche.
- **Trémie proposée** : rectangle de l'empreinte de toute la volée (pas de calcul d'échappée, aucune règle).
- **Niveaux** : la volée reste à sa place si l'altitude d'un niveau change ; la hauteur affichée suit les niveaux, la
  volée est recalée à la première modification depuis l'Info entité.
- **En-tête de l'Info entité** : l'en-tête reste celui du groupe ; la ligne « Escalier » et ses valeurs suivent.
