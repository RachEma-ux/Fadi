# État ASP-L07

Les familles 09 et 10 réutilisent le calcul astronomique F17 du modèle Planche. La sélection d’un site lit les coordonnées WGS84, leur origine et la révision dans le client Sites. La saisie libre reste possible. La conversion civile demande un fuseau IANA et refuse les heures impossibles ou ambiguës. Le tableau montre six échantillons sur une heure, avec azimut vrai et hauteur géométrique.

Le noyau calcule une durée potentielle au récepteur par intégration au milieu de chaque intervalle si une silhouette référencée et complète est fournie. L04 ne fournit pas de maillage qualifié des obstacles. L’interface indique donc la durée comme indisponible. L’irradiation requiert une méthode énergétique distincte. L’exactitude de la durée dépend du pas et de la résolution du masque.

## Vérifications

- Vitest 5.0.3 : 14 assertions de test réussies dans les deux suites `soleil.test.ts` et `soleil-l5.test.ts`. Référence SPA Golden à 0,05°, nuit, orientation du modèle, durée résiduelle, occultation et dates civiles.
- TypeScript strict sur le composant, son adaptateur et leurs dépendances.
- Chromium 156.0.8078.79, composant React à 390 × 844, vraie exécution F17 avec deux réponses Sites simulées : sélection de la révision 2, six lignes de trajectoire, retrait du résultat et alerte après saisie d’une heure ambiguë.
- La qualification complète du parcours avec API distante, session et publication relève de la recette intégrée.
