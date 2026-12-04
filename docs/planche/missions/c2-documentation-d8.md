# C2.D8 · Chantier, revue et variantes

État : Hors main selon l’inventaire ; vérifier le détail source. Vague : V4. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Intégrer photos épinglées, réserves, remarques de revue et comparaison de variantes avec vues et plans synchronisés.

## Source, dépendances et limites

- [Spécification C2, volet documentation](https://github.com/RachEma-ux/Fadi/blob/7fbeee2944bc902fd4ff8cd006be9f5ce93215cf/analyses/specifications/C2%20Note%201.md).
- D5 à D7 consécutifs sur un projet de référence ; une même interface de suivi d’indices et de variantes.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Exercer D5 à D8 sur un même projet et respecter les permissions ; conserver le volet présentation terminé.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
