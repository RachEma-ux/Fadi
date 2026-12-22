# F04.2 / F04.4 — Opérations et recalcul d’un volume composé

Dans **Info entité**, sélectionner un volume composé fermé. Le premier solide actif reste la base ; les autres peuvent monter/descendre, être activés ou désactivés, ou changer d’opération (union, soustraction, intersection). Un solide inactif reste dans la liste. Un volume composé peut être source d’un autre, via la commande native et la case « Garder les volumes modifiables » ; sa ligne le signale, sans écraser l’historique du sous-volume. Une opération réussie est un seul pas d’annulation. En cas de refus du moteur, le dernier résultat valide reste la géométrie utilisée par la vue et les sorties (coupes, métrés, exports). Aucun export ne reçoit les sources.

Le recalcul de la liste ou la fermeture d’un volume utilisent le même calcul natif. Quand le calcul part hors du fil principal, le dernier résultat reste un **aperçu provisoire**. En édition ouverte, le pointillé du dernier résultat existe déjà. Annuler ou changer de Planche, de contexte, de cible ou de version empêche l’application d’une réponse périmée ; le calcul lourd ne se replie pas sur le fil principal si le Worker n’est pas disponible. Au-delà de 5 secondes il est arrêté (budget du Worker de maillage existant). Un arrêt n’ajoute pas de pas d’historique et ne modifie rien. Pour la liste d’un composant partagé, une définition est recalculée pour toutes ses occurrences ; un verrou sur l’une d’elles bloque la modification. Les autres parcours suivent les règles historiques de copie privée.

## Choix mesuré du seuil

Commande reproductible : `node apps/web/e2e/mesurer-volume-recalcul.mjs`. Deux octaèdres fermés subdivisés puis normalisés, décalés de 0,743 m, union inchangée ; somme des faces actives. Vrai Manifold WASM, Node v24.22.3, AMD EPYC 9V74, 9 vCPU visibles, 7 mesures après un échauffement du fil principal par taille. Chaque Worker à froid reçoit uniquement les définitions utiles ; sa durée de retour inclut démarrage, transferts et chargement WASM. Les valeurs sont en millisecondes, p50 / p95 (sur sept essais le p95 de rang supérieur vaut le plus long essai ; ce n’est pas une garantie de performance sur d’autres appareils).

| Faces actives | Synchrone p50 / p95 | Worker retour p50 / p95 | Worker calcul p50 / p95 |
|---:|---:|---:|---:|
| 16 | 2,22 / 5,41 | 100,59 / 202,22 | 9,50 / 12,41 |
| 64 | 3,61 / 7,85 | 96,52 / 102,32 | 13,45 / 14,61 |
| 256 | 9,55 / 10,05 | 114,08 / 132,69 | 28,93 / 40,44 |
| **1 024** | **38,24 / 56,71** | 170,95 / 253,26 | 77,94 / 120,71 |
| 4 096 | 203,20 / 346,96 | 407,90 / 529,75 | 284,29 / 352,39 |

Règle : basculer à la première taille mesurée qui franchit **50 ms au p95** en synchrone, soit **1 024 faces actives**, occurrences imbriquées comptées. La bascule réduit le blocage du dessin et non la durée totale ; sous le seuil, on évite le démarrage du Worker. Un deuxième relevé sur la même géométrie a aussi franchi 50 ms pour la première fois à 1 024 faces (53,57 ms). Mesure Node, à requalifier sur machines moins rapides si nécessaire ; aucune condition de temps n’entre dans la CI. Les temps dépendent aussi de la topologie et de l’intersection.

Recettes : `volume-compose-liste.test.ts`, `volume-compose.test.ts` (vrai Manifold, ordre non commutatif, export du résultat seul, composant partagé), `planche-volume-worker.mjs` (vrai fil Node, résultat identique et arrêt), `planche-volume-operations.mjs` (Chromium : Info entité, Undo, aperçu et abandon).

## Arêtes en défaut (F04.3)

Le refus d’une édition de liste indique les arêtes de la première source active non conforme, lorsque le contrôle d’incidence de F06 permet de les identifier. Voir/Masquer et Maj+Q X utilisent la même commande. Précédent/Suivant parcourent les arêtes sans sélectionner, déplacer ni modifier le volume ; le tracé tient compte du chemin de l’occurrence affichée. En cas de refus qualifié, la liste reste dans son état précédent, au même pas d’historique. Pour un motif sans arête qualifiable, le message historique est conservé. Le diagnostic n’est ni exporté ni enregistré.

Contrôles : `volume-compose-diagnostic.test.ts`, `volume-defauts-rendu.test.ts` et la section F04.3 de la recette Chromium existante `planche-volume-operations.mjs`.
