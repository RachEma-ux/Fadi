# F10.C2.3 — Sorties vectorielles de la Planche

## Perspective SVG

Ouvrir Plan vectoriel (Ctrl+F7), sélectionner « Perspective actuelle », puis exporter le SVG. La commande utilise la position, la cible et le champ de la caméra native en perspective. Le tracé vectoriel conserve la visibilité des arêtes. Le SVG indique explicitement « Sans échelle » (aucune cote métrique, même si le fichier a une dimension papier). La vue, le document et la caméra ne sont pas modifiés. Une caméra parallèle n'est pas convertie en perspective par l'export.

## DXF des feuilles

Dans l'export DXF existant, « Composants en blocs » est désactivé par défaut. Sans cette option, le fichier reste inchangé. Avec l'option, les arêtes compatibles d'une occurrence native dans une fenêtre orthographique non coupée sont regroupées en bloc. Deux occurrences d'une définition partagent un bloc seulement si leurs lignes projetées sont identiques à une translation près, à la précision DXF, avec mêmes calques et types de traits. Les rotations ou styles différents qui changent le dessin donnent des blocs distincts. Les unités et coordonnées sont celles du DXF natif.

Les projections de coupe et les géométries sans provenance native compatible restent à plat, comme dans l'export historique. La sortie ne reconstruit pas de composants imbriqués ; elle ne transforme pas les hachures, cotes ni habillages papier en blocs. Le rapport distingue les définitions, les insertions et les occurrences attribuées restées à plat.

## Vérifications reproductibles

- `sorties-vectorielles-f10.test.ts` : caméra, SVG, regroupement, aplatissement des coupes, conservation des coordonnées et compatibilité par défaut.
- `dxf-feuilles.test.ts` : non-régression du format existant.
- `apps/web/e2e/planche-sorties-vectorielles-f10.mjs` : en navigateur sur une application de test, export SVG, caméra stable, DXF avec/sans blocs et retour à l'export classique.
