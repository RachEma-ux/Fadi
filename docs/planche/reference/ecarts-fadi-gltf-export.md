# Écarts déclarés — Exporter en glTF binaire (.glb) (F15 Import/export, lot 4b)

Maquettes : `analyses/familles/F15-Import-export/lot-4b-export-gltf/maquette-f15-4b-a-menu-exporter.png` et
`…-4b-b-panneau-export.png`. Demandé par F23 (lot 3 bis, aller-retour avec Blender) et utile à F14 (rendus) ; F15 est le
seul à écrire ce format. Feuille de route : `analyses/familles/F15-Import-export/Feuille de Route - F15 Import-export, interopérabilité.md`.

## Ce qui est livré
- Menu Planche > Exporter : « Exporter en glTF (.glb) » après STL ; le titre devient « Exporter en IFC, OBJ, STL, glTF »
  (« …, glTF, DXF » avec l'extension Échanges DXF). Commande Ctrl+Maj+Espace, Maj+I, B (famille Échanges, B comme
  « binaire »), icône `package-export`. Les deux ouvrent le panneau Exporter existant au format « glTF 2.0 binaire (.glb) ».
- Panneau Exporter, format glTF : repère écrit « …, tourné Y vers le haut (règle du glTF) », lignes Hiérarchie, Composants
  et Matières sous « Ce qui sera écrit » ; rapport prévu avec les lignes Matières (écrites, omises) et Composants ; note
  sur Blender et le retour par Formats des fabricants. Le bouton Exporter télécharge le .glb et son .rapport.txt.
- Modèle (`packages/sandbox-planche-model/src/echanges-gltf.ts`, sans dépendance) : un nœud par occurrence, avec son nom
  et sa pose, imbriqué comme dans la Planche ; un maillage par définition (et matière héritée), si bien qu'un composant
  posé plusieurs fois n'est écrit qu'une fois ; une primitive par matière ; normales des faces ; matières en
  `pbrMetallicRoughness` (couleur sRGB ramenée en linéaire, opacité en `BLEND`), double face. Mètres. Le nœud racine
  porte la rotation Z vers le haut → Y vers le haut, inverse exact de celle de l'import (#519) : l'aller-retour rend les
  mêmes poses (recette). Octets reproductibles. Fichier contrôlé sans erreur ni avertissement par le validateur Khronos.
- Coordonnées : modèle, repère de travail et coordonnées projetées comme pour l'OBJ ; la géométrie libre est ramenée
  près de l'origine et le décalage est porté par son nœud (double précision), pour garder le millimètre en coordonnées
  projetées. Il en va de même pour chaque définition de groupe ou de composant : son maillage est ramené près de l'origine
  et porté par un nœud enfant de l'occurrence qui tient le décalage (les objets imbriqués gardent leur pose, le maillage
  reste partagé). L'unité d'origine est refusée avec son motif : le glTF est en mètres par définition.

## Écarts
- Textures : non écrites (la Planche ne les porte pas encore, F12) ; la ligne Matières le dit.
- Une face sans matière reçoit dans le fichier une matière neutre, non métallique, nommée « Sans matière » et marquée : sans
  elle, le format la lit comme un métal, noir à l'ombre. Elle n'est pas comptée, et l'import la laisse de côté.
- Une face glTF n'a qu'une matière : la matière du recto est écrite, celle du verso est laissée de côté. Les faces
  concernées sont comptées dans le message final, les matières portées seulement par des versos dans la colonne
  « omis » de la ligne Matières.
- Arêtes libres, annotations, objets masqués ou de balises éteintes non inclus : laissés de côté et comptés, comme pour
  l'OBJ.
- « Hiérarchie » compte les groupes écrits ; les composants sont comptés à part.

## Raccourcis
Trois temps après Ctrl+Maj+Espace : Maj+I (famille Échanges), puis B.
