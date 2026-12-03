# Écarts déclarés — Ouvrir un fichier SVG avec ses groupes (F15 Import/export, lot 1)

Maquettes validées par Roch (point 32, 29.11.2026, « Ok pour tout ») :
`analyses/familles/F15-Import-export/lot-1-svg/maquette-f15-1a-menu-importer.png` et `…-1b-ouvrir-svg.png`.
Feuille de route : `analyses/familles/F15-Import-export/Feuille de Route - F15 Import-export, interopérabilité.md`.

## Ce qui est livré
- Menu Planche > Importer : « Importer un fichier SVG… » après STL ; le titre devient « Importer en IFC, OBJ, STL, SVG »
  (« …, SVG, DXF » avec l'extension Échanges DXF). Commande Ctrl+Maj+Espace, Maj+I, S (famille Échanges), icône
  `file-code-2` (`file-type-svg` est pris par « Exporter la feuille en SVG », C2 D2).
- Le fichier choisi est archivé tel quel en base (`/sandbox/references`, format `svg`) au moment de Poser ; sans archive,
  rien n'est posé et le motif est affiché (D-GD-29).
- Le fichier choisi est lu par le lecteur de « Coller un tracé » (#511) et ouvre le même panneau, intitulé « Ouvrir un
  fichier SVG » : fichier, type, groupes (« 3, dont 1 imbriqué »), tracés, sommets, courbes approchées, éléments refusés
  par genre (« 1 (texte) »), case « Garder les groupes du fichier » et arbre des groupes, unité (demandée si le fichier
  n'en déclare pas), échelle, plan de pose, Poser.
- Modèle (`packages/sandbox-planche-model/src/echanges-l6.ts`) : chaque `<g>` est relevé, nommé par `inkscape:label`,
  `data-name` ou `id`, sinon « Groupe n » ; un groupe qui ne porte aucun tracé (même par ses enfants) est écarté.
  `poserTracesGroupes` pose tout dans un groupe nommé d'après le fichier (sans l'extension), les groupes du SVG imbriqués
  comme dans le fichier ; les contours fermés deviennent des faces. Une seule opération, un seul pas d'annulation.
- Case décochée : tout va dans le groupe du fichier, sans sous-groupe.
- Collage d'un SVG à groupes : même case ; les groupes sont posés au premier niveau, sans groupe englobant. Un collage
  sans groupe se comporte comme avant.
- Couleurs de remplissage (attribut `fill` ou `style`, héritées des groupes, « none » exclu) : ignorées et comptées ;
  le message final les annonce, la ligne « Couleurs de remplissage » du rapport de collage les compte.

## Écarts
- La note du panneau de la maquette parlait d'un « rapport d'échange joint » : le collage et l'ouverture d'un SVG ne
  joignent pas de fichier de rapport (comme le collage livré au cas 2). La note dit à la place que les couleurs sont
  ignorées et comptées, et le message final donne le compte.
- Le noir implicite du SVG (élément sans `fill`) n'est pas compté comme couleur de remplissage.
- L'arbre des groupes montre les groupes posés et leurs tracés directs ; il n'est pas repliable.
- Textes, images, références (`use`) et objets intégrés restent refusés (comptés par genre), comme au collage.
- La recette tourne dans la tranche planche de la CI et figure dans `E2E_DEFAUT` du déployeur de préproduction (les deux
  listes doivent être identiques, contrôle `deployment-sources`) : le script `fadi-preprod` change d'empreinte et se
  réinstalle sur le serveur.

## Raccourcis
Trois temps après Ctrl+Maj+Espace : Maj+I (famille Échanges), puis S.
