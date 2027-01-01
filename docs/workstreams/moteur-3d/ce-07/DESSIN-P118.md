# Dessin de P.118, avant et après (critère 10)

Relevé du 1er janvier 2027, 17 h 05 à 17 h 24 (Zurich), exemple public du dépôt. Relevé brut : [dessin-p118.json](dessin-p118.json).

| | |
|---|---|
| Avant | main `fc211bfcc`, 25 décembre 2026, avant le regroupement des dessins (lot E03) |
| Après | `af69e913c`, tête de la PR #971 |
| Banc | `scripts/bench/dessin-p118.mjs` : trois tours, versions en alternance, ordre inversé à chaque tour, dix gestes par vue |
| Machine | 4 cœurs, **sans carte graphique**, Chromium 141, fenêtre 1 280 × 900 |

## Résultat

Médiane des trois tours. « Processeur » est le temps de calcul de la page par image, hors rendu logiciel.

| Vue | Dessins par image | Triangles | Processeur p50 | Processeur p95 |
|---|---:|---:|---:|---:|
| Atelier, avant | 303 | 67 624 | 2,2 ms | 3,1 ms |
| Atelier, après | 303 | 67 624 | 2,4 ms | 3,5 ms |
| Planche, ensemble, avant | 438 | 15 454 | 3,6 ms | 5,0 ms |
| Planche, ensemble, après | **13** | 15 454 | **1,5 ms** | 3,5 ms |
| Planche, de près, avant | 264 | 15 454 | 2,4 ms | 3,6 ms |
| Planche, de près, après | **13** | 15 454 | **1,1 ms** | 1,9 ms |

- **Planche** : 34 fois moins de dessins pour les mêmes triangles, et moitié moins de calcul par image (p50).
- **Atelier** : rien ne change, comme prévu. Ses objets étaient déjà groupés, et E03 n'y touche pas. L'écart de 0,2 à 0,4 ms est
  dans la dispersion des trois tours.
- Les comptes de dessins et de triangles sont identiques aux trois tours. Les durées dépendent de la machine.
- La Planche ne dessine pas tout P.118 : mobilier, garde-corps, poteaux et escalier B n'y sont pas repris.

## Budgets

**Approuvés par le coordinateur le 1er janvier 2027.** Les mesures sans carte graphique viennent de cette fiche et de
[E26](MESURES-P118-E26.md).

**Bloquants en CI : les comptes seulement.** Ils ne dépendent pas de la machine.

| Sur P.118 | Mesuré | Budget | Contrôle |
|---|---:|---:|---|
| Atelier, triangles et dessins | 67 312 et 303 depuis la rampe pleine (67 624 au relevé) | exactement ces valeurs | `moteur-3d-sans-gpu` |
| Planche, dessins par image | 13 | 20 au plus | `gde-p118` |

**Contrôlés au banc local : durées et mémoire.** Les machines de la CI varient trop : le même code y a pris de 512 à 611 secondes
le même jour pour une seule recette. Méthode : la version de référence et la nouvelle sur une même machine au repos, en
alternance, trois tours au moins, médiane ; machine et versions écrites dans la fiche. Machine de référence : 4 cœurs Intel Xeon
à 2,10 GHz, 16 Go, sans carte graphique, Chromium sans écran.

| Sur P.118 | Mesuré | Budget | Banc |
|---|---:|---:|---|
| Calcul par image, p95, Atelier et Planche | 3,5 ms | 8 ms | `dessin-p118.mjs` |
| Intervalle entre images en tournant, p50 et p95 | 16,7 et 50 ms | 17 et 50 ms | `compute-p118-navigateur.mjs` |
| Clic jusqu'à l'image suivante, p95 | 88 ms | 100 ms | `compute-p118-navigateur.mjs` |
| Mémoire de la page en 3D | 29,5 Mo | 40 Mo | `compute-p118-navigateur.mjs` |
| Pic du processus de rendu | 320 Mo | 400 Mo | `compute-p118-navigateur.mjs` |

L'intervalle entre images, sans carte graphique, est une référence entre versions, **pas une promesse faite à l'utilisateur**.
Carte graphique réelle et téléphone : **non évalués** (PLA-512, décision Q11).
