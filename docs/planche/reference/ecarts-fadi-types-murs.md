# Écarts Fadi — types de murs en couches et remplacement (cas 4 du catalogue des extensions, lot C1, suite point 2)

Référence du panneau « Types de murs », du remplacement de type dans Info entité, du champ Type de la barre de l'outil Mur
et de l'export IFC des types (fiches D4-F5-004, D4-F5-123 et D4-R-001 du catalogue des extensions ; maquettes
`c1-suite-2a-types-murs.png` et `c1-suite-2b-remplacer-type.png`, accordées par le maître d'ouvrage le 29 novembre 2026
— point 16 — avec les deux propositions : types gardés dans la Planche, bibliothèque du serveur plus tard ; types de baies
dans un point à part, plus tard).

## § 1 — Commande et panneau

- **Types de murs** : Ctrl+Maj+Espace, Maj+B, Y (famille Bâtiment du menu par familles ; icône et entrée dans Outils,
  panneau du même nom). Rejouer la commande ferme le panneau.
- **Liste** des types de la Planche : nom, épaisseur lue (somme des couches), nombre de couches, nombre de murs posés.
  Aucun type n'est fourni par Fadi : la liste d'une nouvelle Planche est vide.
- **Gestes** : Nouveau type, Depuis le mur sélectionné (un seul mur sélectionné ; reprend ses couches et rattache le mur au
  type créé), Dupliquer (« … (copie) »), Supprimer (seulement sans mur, sinon grisé avec le motif).
- **Éditeur** : nom, couches de gauche à droite (sens du tracé) — nom facultatif, épaisseur, monter, descendre, retirer —,
  Ajouter une couche (douze au plus). L'épaisseur est lue, jamais saisie. Une couche changée est marquée « était … ».
- **Appliquer aux n murs** : tous les murs intacts du type sont reconstruits en un pas, chacun garde son axe et son côté
  de référence ; un mur modifié à la main n'est pas reconstruit, il est nommé dans la note (jamais changé en silence).
  Rétablir rend le brouillon du type tel qu'il est dans la Planche.

## § 2 — Info entité et barre de l'outil Mur

- **Info entité d'un mur** : ligne « Type » (nom, ou « sans type ») et « Remplacer le type… » : nouveau type choisi
  (nom · épaisseur · couches), tableau « Gardé » (axe et côté de référence, baies hébergées nommées, raccords recalculés,
  repère et niveau), épaisseur avant et après, Remplacer en un pas, Annuler.
- **Plusieurs murs sélectionnés** : la même ligne apparaît dans Info entité (« Multiple » si leurs types diffèrent) et le
  remplacement vaut pour tous, en un pas, tout ou rien (un mur modifié à la main refuse le remplacement entier, dit).
- **Barre de l'outil Mur** : champ « Type » (sans type, ou un type de la Planche) ; choisi, il remplit le champ Couches
  (l'épaisseur devient lue) et le mur posé porte le type. Changer les couches à la main fait quitter le type au prochain
  mur posé.
- **Changer les couches d'un mur typé** dans Info entité lui fait quitter son type (il ne suit plus son type).

## § 3 — Export IFC

- Un mur d'un type part en **IfcWall** rattaché par IfcRelDefinesByType à son **IfcWallType** ; les couches du type sont
  un **IfcMaterialLayerSet** (une IfcMaterialLayer par couche, épaisseur en mètres) associé au type par
  IfcRelAssociatesMaterial. Une couche sans nom n'a pas d'IfcMaterial (rien inventé). Un type sans mur n'est pas écrit.
- Un mur sans type reste un IfcBuildingElementProxy, comme le reste de la Planche.

## § 4 — Écarts déclarés

1. **Aperçu en bleu sur le dessin** (maquette 2b) : non livré ; le mur choisi reste sélectionné (surligné) et l'épaisseur
   avant et après est écrite dans le cadre de remplacement.
2. **Texte de la ligne d'état** de la maquette 2a (« couche brique 0,14 → 0,15 ») : la ligne d'état donne la note du geste
   une fois appliqué ; avant, l'alerte est dans le panneau.
3. **Couleurs par couche** du plan de la maquette : non livrées (les couches gardent la représentation de l'étape 7).
4. **Types de baies** (D4-F5-123 les cite) : point à part, plus tard (accord du 29 novembre 2026).
5. **Bibliothèque du serveur** : les types vivent dans la Planche ; leur copie d'une Planche à l'autre par la bibliothèque
   viendra plus tard (accord du 29 novembre 2026).
6. **Mur verrouillé** : il compte comme modifié pour la reconstruction (garde de régénération), il n'est donc pas
   reconstruit ; il est nommé dans la note.
