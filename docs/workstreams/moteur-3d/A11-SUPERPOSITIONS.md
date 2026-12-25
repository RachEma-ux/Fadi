# A11 · Service commun de superpositions d'analyse

Demande PLA-019 : légende, plage de valeurs, unité, provenance et « non évalué » communs à tout résultat d'analyse.

## Contrat (`apps/web/src/lib/moteur-3d/superpositions.ts`)

L'analyse fournit sa révision, son titre, son unité, sa source, ce qu'elle ne prend pas en compte, une palette et des points
(position, normale, aire, valeur ou `null`). `composerSuperposition` rend la superposition, ou un motif :

| Motif | Cause |
|---|---|
| `resultat-absent` | rien n'a été calculé |
| `revision-perimee` | le dessin ou les réglages affichés ne sont plus ceux du calcul |
| `unite-absente`, `source-absente` | l'analyse ne dit pas son unité ou sa source |
| `resultat-illisible` | nombre infini, position illisible, aire nulle, palette vide |
| `sans-valeur` | aucun point n'a de valeur |

Une valeur `null` reste hors de la plage et des classes, en gris : jamais zéro. Le service ne calcule aucune analyse, ne
contient aucun texte et ne dit jamais « conforme ».

Deux options : `plage`, commune à deux cartes à comparer (avant et après) ; `aPart`, une valeur réelle montrée hors des
classes (« Sans ombre ajoutée » vaut zéro, ce n'est pas une valeur absente).

## Écran

- `LegendeSuperposition` : titre, plage et unité toujours lisibles ; classes, points « Non évalué », source et « Non pris en
  compte » dans la partie ouverte. Pliée au départ sur téléphone.
- `SuperpositionRetiree` : la carte périmée quitte la vue, qui dit pourquoi et propose de recalculer.
- Planche : `PlaceLegende` mesure ce qui flotte en bas et en haut de la vue ; la légende ne passe jamais derrière.

## Brancher une analyse

Écrire son entrée (voir `entreeIrradiation`, `modules/sandbox/planche/legende-analyse.tsx`), la composer avec la révision
affichée, dessiner `valeur.points`, montrer la légende. Le contrat F17 (`lib/contrats-projet/superpositions-a11.ts`) garde la
vérification propre aux heures d'ensoleillement et alimente ce service.

## Branchées

Heures d'ensoleillement, irradiation, ombres cumulées et ombre sur les voisins. Le contrat F17 ne porte plus ni classes ni
palette : il vérifie le résultat des heures, le service le colore. Pour l'ombre sur les voisins, un essai compare chaque
couleur à celle des classes natives de `sandbox-planche-model`.

## Hors de ce lot

GeoData garde sa légende, plus riche (classification, version, motif d'absence). Déformations, flux, phases et métrés n'ont
pas de carte de couleurs : rien à brancher tant que ces résultats n'existent pas.
