# F18.2 · Disperser et Varier au hasard

Dans la Planche : **Ctrl+Maj+Espace → Maj+Q → I** ou **V**. Ces deux commandes utilisent la colonne Composants dynamiques, sans nouvel outil permanent. Les nombres sont saisis dans ce panneau ; pas de changement du champ Mesures du canevas.

| Point | Comportement |
|---|---|
| Disperser | Une définition représentée par une instance dans le contexte, puis une sélection de faces. Nombre exact ou densité ramenée par arrondi à un nombre sur l’aire réelle. Triangulation native stricte, trous et orientation des faces préservés. Écart 3D minimal calculé entre les poses, verticale par défaut ou orientation sur la normale. Rotation en degrés et échelle positives bornées par la saisie. |
| Aperçu | Marqueurs bleus aux futures positions, rouges pour les retraits. Ils ne représentent pas le maillage intégral de l’instance. Pas d’écriture avant « Appliquer » ; une modification de la sélection, de la graine, de la source, du contexte ou du modèle invalide le résultat. |
| Varier | Translations bornées selon les trois axes, rotation, échelle, matières facultatives et remplacement sous forme d’un composant compatible. Les quotas de remplacement et de retrait sont disjoints et arrondis sur la sélection initiale. Un remplacement garde l’identité de l’occurrence ; une ouverture, un objet IFC ou une donnée d’extension interdit son remplacement arbitraire. Une sélection de faces varie par pousser-tirer natif. |
| Historiques et variantes | Un seul pas via l’opération native ; le delta se rejoue. Les nouveaux objets de la racine deviennent propres à la variante active. Sur les occurrences de base, Varier prépare des copies propres à la variante et masque les originaux dans cette variante seulement. Ne modifie pas les arêtes ou les faces voisines non propres ; l’édition imbriquée est refusée si une variante est active. |
| Refus et budgets | 2 000 occurrences, 100 000 triangles, 200 000 essais de candidats et 1 000 000 de comparaisons d’écart pour la commande Planche. Pas d’application partielle après refus. Le Site garde ses bornes historiques. |
| Site F09 | Le Site conserve ses courbes, exclusions, cotes du terrain et calcul des proportions. Une fonction pure, dans le Worker qui exécute déjà l’extension, prend les points candidats et rend l’état du tirage sous forme de continuation locale. Aucun accès ou droit nouveau, aucun appel RPC. Un hôte dépourvu de cette fonction conserve la boucle historique. Le paquet Site est régénéré en 1.9.1 par son assembleur, protocole inchangé. |

La suite de l’extension Site compare les deux chemins via le vrai exécutant et les services Planche : matrice complète de chaque pose sérialisée en Float64 big-endian, sans tri des instances, y compris des points sans cote de terrain. Le modèle contrôle les normales, la verticale, les refus sans mutation, l’identité des remplacements et la reprise du delta avec une autre variante intacte.

## Recette et CI

`BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dispersion-variation node apps/web/e2e/planche-dispersion-variation.mjs`

Dans le job Planche :

```sh
set -o pipefail
OUT=atelier-captures/planche-dispersion-variation node apps/web/e2e/planche-dispersion-variation.mjs 2>&1 | tee -a e2e.log
```

Préprod : ajouter `planche-dispersion-variation` à `E2E_DEFAUT` au rang équivalent. Les workflows et l’exécution préprod ne sont pas modifiés par ce patch. La recette travaille sur des Planches jetables de deux comptes, vérifie l’échec d’espacement, l’annulation, l’invalidation d’aperçu et l’ordre des poses à la même graine.
