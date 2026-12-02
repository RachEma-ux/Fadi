# Écarts Fadi — élévations développées cotées (cas 4 du catalogue des extensions, lot C1, étape 8)

Référence du panneau « Élévations développées » et de la vue déroulée posée sur une feuille (fiche D5-F6-032 du catalogue
des extensions, lot C1 du cas 4 « Noyau ou hôte » ; maquettes `c1-etape-8a-choisir-murs.png` et
`c1-etape-8b-elevation-feuille.png`, accordées par le maître d'ouvrage le 29 novembre 2026 ; question des objets montrés
tranchée en **13b** : objets jusqu'à une profondeur saisie, **0,05 m par défaut**). L'outil de référence n'a pas
d'élévation développée : la commande est **déclarée** au catalogue avec le statut `fadi`.

## § 1 — Commande et panneau

- **Élévations développées** : Ctrl+Maj+Espace, Maj+B, N (famille Bâtiment du menu par familles ; icône et entrée dans
  Outils, panneau du même nom). Rejouer la commande ferme le panneau. **Raccourci Fadi** : N (V, prévu par la maquette, est
  pris par « Collisions » de l'extension Coordination et structure).
- **Choix des murs par clics dans le dessin**, panneau ouvert : un mur cliqué rejoint la liste s'il prolonge le déroulé
  (raccordé bout à bout au précédent ou au suivant), trois au plus ; « Retirer » par ligne, « Vider la liste ». Un mur en
  L tracé d'un seul tenant compte pour un mur et donne deux pans.
- **Réglages** (sans raccourci) : nom de la vue (E1, E2… proposés), côté vu (intérieur du linéaire, trouvé d'après le
  sens des angles, ou extérieur), profondeur des objets montrés (dos à … m au plus du nu, 0,05 par défaut, 0 à 10 m),
  échelle de la série, feuille (nouvelle ou existante).
- **Lu, jamais saisi** : référence des hauteurs (sol fini du niveau du premier mur, sinon son niveau brut, sinon le pied
  du mur, dit en clair), longueur déroulée, compte des objets numérotés et **sans numéro, signalés** en rouge.
- **Aperçu** : la feuille composée avec la seule vue, en image dans le panneau. **Poser sur une feuille** : crée la feuille
  si besoin et y ajoute la fenêtre, en un pas d'annulation.

## § 2 — Vue déroulée

- **Ordre du déroulé** : depuis l'extrémité libre du premier mur choisi (angle 0), de gauche à droite pour qui regarde
  le côté vu ; côté extérieur, la suite est lue dans l'autre sens.
- **Nus** : ceux du côté vu (axe décalé de la demi-épaisseur ou de la référence du mur), raccourcis aux angles intérieurs,
  allongés aux angles extérieurs ; hauteur de chaque pan = celle de son mur.
- **Plis** : trait mixte à chaque angle.
- **Objets montrés** : groupes et composants de la racine (hors murs et objets masqués) dont la face arrière est entre
  le nu et la profondeur saisie ; dessinés par leur boîte projetée. **Numéro** : premier mot du nom de l'occurrence
  s'il finit par un chiffre (celui que la numérotation en série écrit) ; sinon dessiné **en tirets avec « sans n° »**,
  jamais numéroté d'office.
- **Cotes** en millimètres : chaîne depuis l'angle 0 (bords des objets et plis), cote par pan dès qu'il y en a deux, cote
  totale ; cotes de hauteur à gauche depuis la référence.
- **Vue liée au modèle** : recomposée à chaque affichage ; un mur effacé laisse la fenêtre vide, signalée.

## § 3 — Écarts déclarés

- **DXF par vue** : la fenêtre d'élévation n'a pas de DXF propre (l'export PDF vectoriel de la feuille la contient).
- **Objets** : dessinés par leur boîte (pas de projection de chaque arête), au plus trois murs par vue.
- **Fenêtre d'élévation** dans le panneau Feuilles : elle affiche « Élévation développée {nom} » à la place du choix de
  scène et de coupe ; on la règle depuis le panneau Élévations (nouvelle pose).
