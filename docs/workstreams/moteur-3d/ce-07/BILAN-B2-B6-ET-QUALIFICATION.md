# B7 — Bilan B2 à B6 et qualification des données et des appareils

État lu dans le code de `main@a0ea9bf72`, le 25 décembre 2026. « Livré » veut dire présent dans ce code. Un lot codé mais pas
encore fusionné est nommé comme tel, et ne compte pas comme livré.

## 1. Bilan des lots B2 à B6

| Lot | Livré | Employé par | Reste |
| --- | --- | --- | --- |
| **B2 + B3** Primitives communes | `lib/calcul` : protocole, hôte de Worker, ordonnanceur, groupe de Workers, empreinte, transferts | Studio (maillage) et Planche (réduction, volume composé) | Import, murs scannés et contrôle d'enveloppe de la Planche ont encore leur propre cycle ; leur passage est codé, à fusionner |
| **B4** Ressources et noyaux | Gestionnaire de ressources, Manifold partagé, client et Worker OCCT communs | Atelier, Studio et Planche | Une seule instance OCCT : fermé, voir la section 4 |
| **B5** Files du serveur | Exports de relief sous bail et jeton, fabriqués hors transaction | GeoData | Travaux Studio et courriels sous bail : codé, à fusionner |
| **B6** Clés, caches, rétention | Contrat `CleCalcul`, registre des caches contrôlé par un test, purge des travaux Studio désactivée par défaut | Registre et purge en place ; `CleCalcul` n'est employé par aucun calcul | Support des exports et dérivés terrain : à décider ([fiche B6e](../ce-06/B6E-ARTEFACTS-OBJET.md)) |

Le maillage 3D de Studio, choisi comme pilote, se calcule déjà hors du fil principal et ne refait que les objets touchés.
La suite codée pour B7 fait qu'un tracé dans une grande étude ne redessine plus toute la planche ; elle est à fusionner.

Restent ouverts pour le serveur : le banc B0e sur le serveur de préproduction, et les solides exacts, que l'API calcule encore
dans son propre processus (`apps/api/src/lib/atelier-exact.ts`).

## 2. Données

| Jeu | Origine et droits | État | Emploi admis |
| --- | --- | --- | --- |
| Exemple P.118 (`p118-exemple-complet.json`, `p118-native-model.json`) | Exemple du dépôt, versionné | **À reprendre** : le modèle a changé depuis B7a | Référence des mesures, après une nouvelle série |
| Corpus S1 à S7 de Studio | Généré par le code, sans donnée de projet | Qualifié pour les essais de charge | Essais répétables, à toute taille |
| Dalles terrain de `fixtures-distantes.ts` | Synthétiques, marquées « test seulement » | Qualifiées pour les essais | Coût d'un rendu, jamais une altitude réelle |
| Projets réels | Privés, hors du dépôt | **Non qualifiés** ici | Mesure locale seulement ; rien n'est versionné |

**La référence B7a ne vaut plus pour une comparaison avant et après.** Elle a été prise sur la conversion en version 2, avec
l'empreinte `e84e96bcfe7e` et le modèle `590d8713…`. Le code en est à la version 6, avec le modèle `c577f1b3…` (façade, dalles et baies
reprises le 22 décembre). Le banc `studio-mesures-p118.mjs` vérifie encore l'ancienne version : il refuserait la série au lieu de
la mesurer. Avant B7c, il faut mettre ces deux constantes à jour, puis refaire deux séries sur un même commit.

## 3. Appareils

| Appareil | Ce qui est mesuré | État |
| --- | --- | --- |
| Banc en conteneur, 4 processeurs, Chromium sans écran | B0d, B7a et les mesures ci-dessous | Qualifié pour comparer deux versions du code sur le même banc, jamais pour annoncer une durée à l'utilisateur |
| Ordinateur avec carte graphique | Rien | **Non évalué** |
| Téléphone et tablette | Rien | **Non évalué** |
| Serveur de préproduction | Rien : aucun essai n'y est lancé | **Non évalué** |

Pour qualifier un appareil, relever son modèle, son système, la version du navigateur et le moteur graphique annoncé par
WebGL, puis jouer deux séries du même banc sur le même commit. L'appareil est qualifié si les étendues des deux séries se
recouvrent. Tant que ce n'est pas fait, aucun gain n'est publié pour lui.

## 4. Mesures du 25 décembre 2026

Conteneur de 4 processeurs, non qualifiant.

**Calcul et orbite en même temps.** Vue 3D de Studio, RDC de l'exemple P.118, trois passages de 4 s par cas. Les calculs sont des
unions exactes de deux cylindres à 60 côtés, enchaînées dans un Worker chacune.

| Cas | Images | Intervalle médian / p95 | p95 de chaque passage | Plus long intervalle |
| --- | ---: | ---: | ---: | ---: |
| Orbite seule | 722 | 16,7 / 16,8 ms | 16,8 · 16,8 · 16,8 | 17 ms |
| Un calcul en cours | 696 | 16,7 / 16,8 ms | 33,2 · 16,8 · 16,8 | 50 ms |
| Trois calculs en cours | 636 | 16,7 / 33,4 ms | 49,9 · 33,3 · 16,8 | 83 ms |

Un calcul laisse l'orbite fluide ; trois lui font perdre environ une image sur huit. Cela va dans le sens d'un compte commun
qui garde un processeur à l'écran. Ici le rendu passe par le processeur (SwiftShader) : la concurrence sur une vraie carte
graphique reste **non évaluée**. Aucun calcul de l'application n'emploie aujourd'hui la carte graphique ; elle ne sert qu'au rendu.

**Une seule instance OCCT pour l'Atelier et Studio (option C) : fermé.** Chaque noyau ajoute 26 à 38 Mo de mémoire occupée au
démarrage et réserve 134 Mo d'adresses ; il démarre en 0,13 à 0,16 s, téléchargement exclu. Fusionner les deux instances
ne gagnerait donc qu'une trentaine de mégaoctets au repos, au prix d'une file commune entre deux modules. Le budget de
calcul du navigateur (PLA-391, codé, à fusionner) obtient ce gain sans fusion : un noyau au repos rend sa mémoire quand l'autre
démarre. À rouvrir si un même écran doit calculer avec les deux noyaux à la fois.

**Préparer la scène de présentation de la Planche.** Sur un projet réel de 499 objets et 17 791 triangles : 0,21 à 0,40 s, dans le
fil principal. L'écran est figé pendant ce temps, au-delà des 50 ms retenus ailleurs pour passer hors du fil. Sur téléphone :
non évalué. Le passage dans un Worker est justifié, à la demande de l'utilisateur seulement ; un cache par révision existe déjà
dans la page (la scène préparée est gardée tant que le dessin ne change pas).

**Taux de réutilisation des caches.** Voir le [registre des caches](../ce-06/REGISTRE-CACHES.md).

## 5. Suite

1. Fusionner les lots codés de la voie B, puis PLA-391.
2. Mettre à jour le banc P.118 et refaire la référence.
3. Mesurer avant et après (B7c) sur ce banc, puis sur un appareil réel dès qu'il est qualifié.
