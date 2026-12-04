# Cas 4 · C5 · C5 dans son intégralité

État : Périmètre entier ; décomposer les sous-étapes. Vague : V1 découpage → V4 clôture. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Décomposer toutes les exigences C5 de la feuille officielle en sous-étapes, avec capacités natives, consommateurs, garde-fous, dépendances et recettes. Identifier et traiter chaque sous-étape, pas seulement celles nécessaires aux premiers lots R.

## Source, dépendances et limites

- [Suivi Cas 4](https://github.com/RachEma-ux/Fadi/issues/526).
- Vérifier l’état de Cas 4 · C3.8 et n’en faire un prérequis bloquant que si le contrat ou la recette le nécessite.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Tester dans Planche que l’hôte et le SDK exposent chaque capacité sans régression pour les extensions existantes. Cette branche de cadrage ne préjuge pas du nombre de futures PR.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
