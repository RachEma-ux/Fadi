# C2.D6 · Indices et révisions

État : Hors main selon l’inventaire ; vérifier le détail source. Vague : V2. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Ajouter les sept capacités D6 : nuages indicés, comparaison, QR de l’indice courant, existant/démoli/construit, visa et lien figé à l’indice.

## Source, dépendances et limites

- [Spécification C2, volet documentation](https://github.com/RachEma-ux/Fadi/blob/7fbeee2944bc902fd4ff8cd006be9f5ce93215cf/analyses/specifications/C2%20Note%201.md).
- D5 et la définition d’une feuille/version figée sont les prérequis de recette.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Prouver que le lien réservé aux membres reste sur son indice après création d’un nouvel indice ; vérifier comparaison, export et droits.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
