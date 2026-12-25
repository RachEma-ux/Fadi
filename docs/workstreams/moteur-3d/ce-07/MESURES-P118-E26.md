# Compute Engine : mesures sur P.118 (lot E26)

Relevées le 25.12.2026 entre 20 h 10 et 20 h 16 (Zurich), **trente relevés par mesure**, exemple public
`p118-exemple-complet`. Centiles au rang : chaque valeur a été réellement observée. Aucun seuil n'est posé ici.

| Banc | |
|---|---|
| Machine | conteneur cloud, Intel Xeon 2,10 GHz, 4 cœurs, 16 Go, **sans carte graphique** (rendu logiciel) |
| Logiciels | Chromium 158.0.8127.88 sans écran, fenêtre 1 280 × 900, Node 22.23.5, PostgreSQL 16 local, base neuve |
| Code | `39c61dd75` : main `fcdc19496`, plus les lots mémoire 3D (A07, STW-1103, PLA-471). À rejouer après la PR Compute |
| Outils | `scripts/bench/compute-p118-calcul.mts` et `compute-p118-navigateur.mjs` ; relevés : `e26-*.json` dans ce dossier |

## CPT-057 · Calcul seul, sans serveur, base ni écran
| Calcul sur P.118 entier | Premier passage | p50 | p95 |
|---|---:|---:|---:|
| Import du modèle natif dans l'Atelier, 1 754 objets | 67,6 ms | 46,3 ms | 50,9 ms |
| Raccords de 220 murs | 8,7 ms | 6,6 ms | 11,3 ms |
| 1 540 maillages 3D, raccords compris | 109,8 ms | 82,2 ms | 92,8 ms |
| Conversion vers Studio, 2 604 commandes | 40,6 ms | 16,9 ms | 22,4 ms |
| Union, intersection ou différence exacte, dans son Worker | chargement du noyau 240 ms | 28,6 ms | 38,7 ms |

**Lecture** : le serveur répond en 781 ms (p50) et 835 ms (p95) à l'installation de l'étude Studio, où la conversion, seule,
prend 17 ms et n'est faite qu'une fois par processus. L'attente vient donc surtout du reste : contrôle et application des 2 604
commandes, écritures en base. Leur partage n'est pas mesuré ici.

## CPT-059 · Part des lectures venues d'un cache
| | À froid | À chaud |
|---|---:|---:|
| Fichiers de l'application venus du cache du navigateur ou du service worker | 0 sur 750 | 750 sur 750 |
| Octets reçus par ouverture de l'Atelier (p50) | 10,2 Mo | 5,4 Ko |
| Premier objet du plan visible (p50 / p95) | 1 650 / 1 941 ms | 1 675 / 2 412 ms |

À chaud n'est pas plus rapide ici : sans réseau réel, télécharger 10 Mo ne coûte presque rien. Le gain sur un téléphone reste à
mesurer. PostgreSQL lit 99 % ou plus de ses pages en mémoire, mais la base d'essai y tient entière : ce taux ne dit rien de la
préprod (12 Go), à relever avec la série B0e. Caches de calcul : **non évalué**, le code ne compte ni lectures ni recalculs (lot E25).

## CPT-060 · Interaction
Clic sur un objet du plan de l'Atelier jusqu'à l'image suivante (Event Timing, pas de 8 ms) : **p50 64 ms, p95 88 ms**, au plus
96 ms. 28 clics sur 30 changent la sélection ; les deux autres retombent sur l'objet déjà choisi ou un voisin superposé.
Union exacte, du clic au résultat affiché : p50 82 ms, p95 93 ms.

## CPT-061 · Image, vue 3D de l'Atelier que l'on tourne
303 appels de dessin, 67 624 triangles, 30 gestes, 2 536 intervalles : **p50 16,7 ms, p95 50 ms**, au plus 117 ms. Travail du
processeur par dessin : p50 2,5 ms, p95 3,4 ms. L'écart est le rendu logiciel, absent d'un appareil réel.

## CPT-063 et CPT-090 · Mémoire et Workers
| Situation | Tas de la page | Pic du processus de rendu |
|---|---:|---:|
| Atelier, plan puis 3D | 20,9 puis 29,5 Mo | 320 Mo |
| Atelier, plan, 30 sélections | non relevé | 440 Mo |
| Studio, avant puis après 30 calculs exacts | 11,9 puis 15,6 Mo | 243 puis 316 Mo |

- **Workers** : 1 à l'ouverture de Studio, 2 au plus ensemble (`studio`, `noyau-exact`), 2 créés pour 30 calculs. Tas : 1,8 et 2,2 Mo.
- **Noyau exact** : 128 Mo de mémoire WebAssembly, les mêmes au premier et au dernier calcul. Le navigateur ne la compte pas dans le
  tas du Worker ; elle est lue dans le moteur lui-même.
- Tampons demandés à WebGL par la vue 3D : 1,8 Mo (textures non comptées). Fuites à l'ouverture répétée : `MEMOIRE-3D-STW-1103.md`
  et `GDE-MEMOIRE-PLA-471.md`.

## CPT-160 · Ouvrir l'Atelier avec un code plus léger (banc V03 rejoué)

Banc d'origine de la voie D, « V03 », rejoué tel quel : `bwrap`, deux PostgreSQL 16.4 / PostGIS 3.4.3 jetables, deux
instances, passages alternés. Trois adaptations : les deux versions comparées, l'Atelier seul, onze paires au lieu de cinq.
Avant = main `fcdc19496`. Après = le même, plus `b7bfa3d31`, qui reprend les correctifs C1 et C2 et **n'est pas encore dans main**.
Série du 25.12.2026, 20 h 25 à 20 h 31 (Zurich), 44 ouvertures, aucune erreur de page.

| Médianes, 11 paires | Avant | Après | Écart apparié [étendue] |
|---|---:|---:|---:|
| Premier objet du plan, à froid | 1 363 ms | 1 127 ms | **−256 ms** [−1 120 à +353], 10 paires sur 11 |
| Premier objet du plan, à chaud | 1 276 ms | 1 106 ms | **−156 ms** [−602 à +124], 10 paires sur 11 |
| Octets reçus à froid, passage en 3D compris | 11,50 Mo | 9,70 Mo | −1,80 Mo |
| Morceau d'entrée du site | 2,27 Mo | 2,13 Mo | −0,14 Mo |
| Premier rendu 3D après le clic, à froid | 1 279 ms | 1 293 ms | +37 ms [−53 à +349] : pas de gain |

Les 653 ms perdues que la voie D avait relevées le 21.12 comparaient deux versions plus anciennes : la perte d'alors n'est pas
rejouée ici, seulement le gain du correctif sur le code d'aujourd'hui. Machine de D : 5 cœurs visibles, quota de 4 ; ici 4 cœurs.

## PLA-416 · Pilote Compute « contour de site » (CE-04)

**Le pilote ne marchait pas hors du fil principal** : son résultat portait deux fonctions, qu'un Worker ne peut pas renvoyer.
Aucun écran ne l'emploie, donc personne n'a vu ce défaut. Correctif et banc dans le lot `pilote-contour` ; mesures avec lui, n = 30 :

| Contour | Calcul sur le fil principal, p50 / p95 | Par le Worker, aller-retour | Fil principal occupé par la copie |
|---|---:|---:|---:|
| P.118, 4 sommets | 0,02 / 0,14 ms | 0,10 / 0,57 ms | 0,02 / 0,05 ms |
| 1 000 sommets, synthétique | 0,64 / 2,4 ms | 1,2 / 4,0 ms | 0,18 / 0,23 ms |
| 20 000 sommets, synthétique | 9,1 / 25 ms | 15 / 26 ms | 2,4 / 3,6 ms |

**Lecture** : aucun gain pour une parcelle, le calcul coûte moins que l'aller-retour. Même à 20 000 sommets, il tient presque
toujours dans deux images. Le reste du critère P2 n'est pas mesuré ici : noyau exact dans CPT-057 ; jeux HCP de G23 non raccordés.

## G5-017 · Journaux comparatifs de B7a
Les quatre relevés cités par `B7A-PROTOCOLE-P118.md` et `B7A-ETAPE-3-REPETABILITE.md` sont dans ce dossier et leurs empreintes
SHA-256 sont exactes (relues le 25.12.2026). Le document `B7B-B7C-PILOTE-P118` n'existe ni dans main ni dans les branches connues.

## Non évalué
| Mesure | Raison |
|---|---|
| Mémoire d'une carte graphique, images par seconde réelles | aucune carte sur ce banc : à relever sur un ordinateur et sur le S24 |
| Téléphone, réseau réel, Firefox et Safari | aucun appareil, boucle locale, Chromium seul |
| Partage de la réponse du serveur entre commandes et base | aucun point de mesure dans le code |
| Plusieurs utilisateurs à la fois | série B0e sur la préprod |
