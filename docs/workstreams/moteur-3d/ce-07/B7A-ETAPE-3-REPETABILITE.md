# B7a · Étape 3 · Répétabilité sur Studio P.118

L’étape 3 rejoue deux fois le parcours d’installation de l’étude exemple Studio P.118 sur le même banc jetable. Elle mesure la variation entre les deux séries et observe séparément un geste utilisateur pendant l’installation. La référence B0d et le relevé de l’étape 2 documentent les exécutions précédentes. Le pilote B7 complet relève de CE-07 et conserve les dépendances du plan. [Visa de l’étape 3 dans #692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874128453) · [Plan V1, §3, §7 et §8](../../../../analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md) · [Référence B0d](../ce-00/B0D-MESURES-REFERENCE.md) · [Étape 2](B7A-PROTOCOLE-P118.md)

## Banc et corpus

- Figer un seul build Web et API et un seul SHA du banc pour les deux séries. Consigner les SHA, la commande, les heures UTC de début et de fin, l’appareil et ses quotas, les versions effectives de Node, Playwright, Chromium, PostgreSQL et PostGIS. Reprendre Chromium système headless, la fenêtre de 1 280 × 900 et la même origine HTTP Web/API sur boucle locale, sans émulation réseau.
- Démarrer le serveur avec une base PostgreSQL/PostGIS locale, neuve et dédiée avant la première série. Conserver le même processus API, le même build et la même base en service jusqu’à la fin de la seconde série, sans redémarrage, vidage de cache ni remise à zéro entre elles. L’historique des comptes et projets de la première série reste en base. Exécuter les séries l’une après l’autre, sans build, recette ni suite de tests en parallèle. Consigner les écarts de configuration ou les interruptions.
- Employer exclusivement l’exemple pédagogique `p118-exemple-complet`. Vérifier les empreintes SHA-256 de `p118-exemple-complet.json` (`86c5b8859bf30a5a3bee0b0b1e0c21d553ea0841b4c15cb370a60138eb211cc5`) et `p118-native-model.json` (`590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd740a4d6285`). Les entrées de la conversion restent les domaines `levels` et `floorDesign`. [Fiche B7a et qualification de l’exemple](../../../../analyses/missions/voie-b-lot-7a-mission.md#2-fixer-la-référence-de-loption-a)

## Deux séries de cinq paires

1. Pour chaque paire, inscrire un compte de recette neuf, importer la référence protégée et préparer les deux copies de travail avant le premier passage. Créer le contexte navigateur de mesure avec les seuls cookies de session. Vérifier l’état `absente` sur chacune des copies avant son essai.
2. Ouvrir la première copie dans le contexte neuf pour le passage froid. Ouvrir la seconde dans une autre page du même contexte pour le passage chaud, après le premier passage. Le profil décrit l’état du navigateur à l’entrée dans Studio. La navigation peut déjà réchauffer les caches avant le clic. Le processus API et la base sont communs aux séries. Au passage chaud, la copie froide contient déjà son étude.
3. Installer les observateurs de réseau et de Workers avant la navigation, puis les observateurs de l’état, de la réponse et des tâches longues avant le clic sur « Charger l’exemple Studio P.118 ». Exiger une requête d’installation unique pour la copie mesurée, HTTP `201`, le lien visible et l’état `complete` relu via l’API. Vérifier une seule étude, les six variantes ordonnées et liées au rapport, l’empreinte de conversion `e84e96bcfe7e` en version `2`, puis la présence du premier mur SVG au RDC. Consigner les erreurs de page. [Banc de mesure](../../../../apps/web/e2e/studio-mesures-p118.mjs) · [Critères de l’étape 2](B7A-PROTOCOLE-P118.md#série-de-mesure)

Le banc est lancé deux fois depuis le même SHA, avec une sortie JSON propre à chaque lancement. Reprendre la commande de l’étape 2 avec `B7A_GESTE` absent pour les deux séries. `API_LOG` désigne le journal privé de l’inscription locale. [Commande du banc](B7A-PROTOCOLE-P118.md#série-de-mesure)

| Mesure | Fenêtre et bornes |
| --- | --- |
| Réponse de l’interface | Du clic d’installation au premier état visible observé. Relever si cet état est l’occupation `aria-busy` ou le lien de l’étude. |
| Réponse d’installation | Du même clic à `responseEnd` de la réponse au POST, avec l’entrée Resource Timing correspondante. |
| Attente et réception | De `requestStart` à `responseStart`, puis de `responseStart` à `responseEnd`, pour la réponse d’installation identifiée. Ces durées côté navigateur englobent le réseau et le traitement. |
| Étude disponible | Du clic au lien de l’étude visible, et de `responseEnd` au lien. Les segments dont une borne manque ou tombe hors du parcours sont « non évalués ». |
| Premier mur SVG au RDC | Du départ de la navigation directe vers la variante RDC au premier mur visible. Ce délai est mesuré à part. |
| Tâches longues | Nombre et durée totale des tâches du document qui chevauchent l’intervalle du clic au lien visible. |
| Réseau, cache et Workers | De la navigation au relevé suivant le lien visible. Relever requêtes observées et terminées, octets encodés des requêtes terminées, indicateurs de cache et de service worker, ainsi que le pic des Workers dédiés observables dans la page. |
| Tas JS | Deux instantanés avant le clic et après le lien visible. |

## Geste « Nouvelle étude » pendant l’installation

Après les deux séries, exécuter le mode dédié `B7A_GESTE=1`. Préparer un compte neuf et deux copies comme pour une paire, puis effectuer un seul essai froid et écrire une trace distincte. Pendant l’installation, effectuer un clic utilisateur via Playwright sur « Nouvelle étude ». Relever le clic de confiance puis la première trame où le formulaire est visible et le bouton porte `aria-expanded="true"`. Vérifier que les deux bornes sont sous `aria-busy` et comprises entre `requestStart` et `responseStart` pour le POST d’installation selon Resource Timing. Mesurer l’intervalle entre ces bornes avec l’horloge de la page. Refermer le formulaire avec « Annuler », vérifier l’absence de POST de création `…/studies` et laisser l’installation aboutir. Si la fenêtre est trop courte ou une borne manque, consigner « non évalué » avec le motif observé. La trace du geste reste hors des agrégats des deux séries. [Bouton dans Studio](../../../../apps/web/src/modules/studio/StudioShell.tsx) · [Formulaire d’étude](../../../../apps/web/src/modules/studio/accueil/AccueilStudio.tsx)

## Relevé et limites

- Pour chaque série et profil, présenter l’effectif, la médiane et l’étendue des observations disponibles. Conserver les paires incomplètes avec leur motif. Les statistiques de durée utilisent les paires conformes, avec « non évalué » pour les mesures indisponibles. Comparer les deux séries puis les situer par rapport à B0d et à l’étape 2 en précisant les écarts de conditions observés. Le p95 et le gain produit restent non évalués. Les écarts de durée entre exécutions décrivent la variabilité observée sur ce banc. Aucun objectif chiffré de durée ne fait partie de ce protocole.
- Les observations concernent une seule configuration et ce parcours Studio. L’ordre froid puis chaud, la composition des données et les caches peuvent évoluer ensemble. Les compteurs CDP sont un relevé de la cible de page, avec des requêtes éventuellement en vol et des catégories cache et service worker qui peuvent se recouvrir. Le temps serveur isolé, les caches du serveur et de PostgreSQL, les Workers hors de la cible, le pic et la rétention du tas, la mémoire système et GPU et le rendu complet restent non évalués. Le geste porte sur l’ouverture de ce formulaire pendant la fenêtre observée.
- Écrire les traces hors dépôt, vérifier récursivement leur contenu et calculer leurs empreintes SHA-256 avant d’en joindre des versions expurgées. Conserver les compteurs, durées, empreintes et métadonnées techniques du banc. Garder les corps HTTP, coordonnées, annexes, captures, journaux privés et identifiants de compte, de projet ou de session hors de la remise. [Périmètre des traces B0d](../ce-00/B0D-MESURES-REFERENCE.md#périmètre-et-traces)

Après les mesures, rejouer la [recette Studio P.118](../../../../apps/web/e2e/studio-exemple-p118.mjs), le [test du service Studio](../../../../apps/api/src/lib/studio-exemple.test.ts) et le [test du convertisseur](../../../../packages/atelier-model/src/studio/exemples/p118.test.ts). Les suites API sur base attestée relèvent de la CI DB-3. La conformité du geste et la recette fonctionnelle restent hors agrégats.


## Relevé du 19 décembre 2026

Le banc est figé à `dfd588402b21be78af254962ca4f451461441de5`. SHA-256 du script `03a3227ae01e808055a1636bbdbbba425555d57d0b600119a5babd74c5f886fa`. Le build Web et API déjà utilisé à l’étape 2 a été conservé. Il vient de `07df212967fbdebce4a28c41e37658fd7f41fbd8`, dont le code produit est celui de `main@77c9e5a9a13d87a359eedcf8555fc2729e7969b1`. L’HTML servi à la même origine a le SHA-256 du fichier Web compilé `82d4c6b6bd50b6e315c323fdef60342cf48128219f58ee90f3cadb68c3f1489d`. Le bundle API a le SHA-256 `bbc5063f5dff35dcaa12c2ede28007bd1e3977835acdfd138d551d79f84332e2`. Les deux empreintes du corpus correspondent à celles annoncées.

Le banc Cloud expose Debian 13 x86_64, Intel Xeon Platinum 8370C, un quota de 4 CPU et une limite mémoire de 16 Gio. Node `24.22.3`, Playwright `1.56.0`, Chromium `156.0.8078.79` headless à 1 280 × 900. PostgreSQL `16.4` avec PostGIS `3.4.3` provient de l’image `sha256:44126d872ac91993766c341e369c539e8196614321765d36a6f1bab0419a5fa5`. Une base jetable neuve et le rôle applicatif non superutilisateur ont été utilisés. Les trois invocations se sont succédé sur la même API et la même base, sans remise à zéro et sans build ou suite de tests concurrente. Le navigateur a été relancé à chaque invocation. Les comptes sont neufs pour chaque paire ou essai et les données des passages antérieurs restent en base.

| Invocation | Début UTC | Fin UTC | Code de sortie |
| --- | --- | --- | ---: |
| Série A | 20 h 28 min 45 s | 20 h 31 min 53 s | 0 |
| Série B | 20 h 31 min 53 s | 20 h 35 min 14 s | 0 |
| Geste, hors agrégats | 20 h 35 min 14 s | 20 h 35 min 42 s | 0 |

Lancer les trois commandes depuis le même checkout au SHA du banc. Le processus API et son journal privé restent en place jusqu’à la fin du geste.

```sh
serie_sha=$(git rev-parse HEAD)
test "$serie_sha" = dfd588402b21be78af254962ca4f451461441de5 || exit 1
for serie in a b; do
  env -u MAILPIT_URL -u B7A_GESTE BASE_URL=http://127.0.0.1:3001 \
    CHROMIUM_PATH=/usr/bin/chromium B0D_SHA="$serie_sha" \
    API_LOG=/chemin/prive/api.log OUT="/chemin/hors-depot/serie-$serie.json" \
    node apps/web/e2e/studio-mesures-p118.mjs
done
env -u MAILPIT_URL BASE_URL=http://127.0.0.1:3001 \
  CHROMIUM_PATH=/usr/bin/chromium B0D_SHA="$serie_sha" B7A_GESTE=1 \
  API_LOG=/chemin/prive/api.log OUT=/chemin/hors-depot/serie-geste.json \
  node apps/web/e2e/studio-mesures-p118.mjs
```

### Deux séries froid et chaud

Chaque série a donné **5 paires valides sur 5**. Les vingt passages ont reçu un seul `201` chacun, avec l’état `complete` relu, une étude et six variantes ordonnées, version `2` et empreinte `e84e96bcfe7e`. Le premier mur SVG du RDC et l’occupation ont été observés dans les vingt passages, sans erreur de page. Les trois segments supplémentaires ont chacun cinq observations dans chacune des quatre colonnes, comme les autres mesures du tableau. Format médiane [minimum–maximum].

| Mesure | A froid | A chaud | B froid | B chaud |
| --- | ---: | ---: | ---: | ---: |
| Clic → premier retour visible, ms | 22,7 [7,9–28,9] | 12,0 [5,8–18,2] | 21,5 [15,4–23,3] | 13,2 [10,1–22,5] |
| Début de requête → premier octet de réponse, ms | 3 357,1 [3 191,4–3 680,4] | 2 893,7 [2 406,0–3 191,7] | 3 562,4 [2 429,7–4 388,5] | 2 382,6 [2 105,4–3 328,3] |
| Premier octet → fin de réponse, ms | 2,2 [0,6–5,7] | 1,3 [0,8–3,3] | 1,0 [0,7–8,9] | 1,1 [0,6–2,4] |
| Clic → fin de réponse, ms | 3 361,7 [3 203,6–3 694,4] | 2 905,7 [2 415,1–3 199,8] | 3 576,0 [2 441,0–4 400,2] | 2 392,1 [2 114,5–3 343,7] |
| Fin de réponse → lien visible, ms | 189,2 [159,9–252,0] | 127,5 [98,5–164,2] | 191,5 [177,5–235,4] | 123,7 [101,5–169,1] |
| Clic → lien visible, ms | 3 613,7 [3 363,5–3 883,6] | 3 033,1 [2 513,6–3 327,3] | 3 761,2 [2 676,4–4 634,3] | 2 515,8 [2 216,0–3 466,9] |
| Navigation RDC → premier mur SVG, ms | 3 120,8 [2 637,1–3 307,2] | 2 720,8 [2 436,6–3 011,3] | 3 348,2 [2 733,9–3 718,2] | 2 702,4 [2 646,8–3 518,8] |
| Tâches longues chevauchant l’installation, nombre | 1 [1–2] | 2 [1–2] | 1 [1–2] | 1 [1–3] |
| Tâches longues chevauchant l’installation, durée totale en ms | 146,0 [130,0–202,0] | 145,0 [64,0–227,0] | 140,0 [106,0–249,0] | 110,0 [70,0–279,0] |
| Requêtes observées au relevé après le lien | 17 [17–17] | 17 [17–17] | 17 [17–17] | 17 [17–17] |
| Requêtes terminées au relevé après le lien | 17 [16–17] | 16 [16–17] | 17 [16–17] | 16 [16–17] |
| Octets encodés des requêtes alors terminées | 5 044 411 [5 043 253–5 044 418] | 680 818 [680 818–681 982] | 5 044 418 [5 043 247–5 044 418] | 681 983 [680 818–683 958] |
| Réponses identifiées comme issues du cache navigateur par CDP | 0 [0–0] | 0 [0–7] | 0 [0–0] | 0 [0–7] |
| Réponses via le service worker | 0 [0–0] | 9 [9–9] | 0 [0–0] | 9 [6–9] |
| Maximum simultané de Workers dédiés observables dans la page | 0 [0–0] | 0 [0–0] | 0 [0–0] | 0 [0–0] |
| Tas JS utilisé avant le clic, octets | 21 111 836 [14 397 408–21 297 200] | 25 392 516 [24 987 908–32 305 532] | 21 135 684 [14 419 496–25 566 408] | 25 183 068 [16 675 304–47 734 000] |
| Tas JS utilisé après le lien, octets | 27 370 404 [15 461 300–29 612 880] | 35 448 260 [34 887 796–47 711 332] | 27 379 952 [27 364 132–29 877 448] | 35 457 072 [34 860 780–54 587 716] |

Le délai du clic au lien a pour médianes 3 613,7 puis 3 761,2 ms à froid et 3 033,1 puis 2 515,8 ms à chaud. Les étendues A et B se recouvrent pour les sept délais de parcours dans chacun des deux profils. Entre la requête et le lien, l’attente du premier octet concentre la plus grande part du délai mesuré. La réception du corps a une médiane comprise entre 1,0 et 2,2 ms selon la série et le profil. Une fois la réponse complète, le lien apparaît en médiane entre 123,7 et 191,5 ms. Les compteurs réseau ne permettent pas de décomposer l’attente entre API, PostgreSQL et transport. Dans les deux séries, le service worker contrôle les cinq passages chauds au relevé et aucun passage froid.

Le cgroup agrégé a compté respectivement 130 et 227 périodes avec limitation CPU sur 1 842 et 1 994 périodes. Les deltas `throttled_usec` sont de 3 002 943 et 7 851 575 µs. Ces compteurs couvrent les exécutions du banc dans le cgroup observé. Ils ne donnent pas le temps de traitement de la requête ni une mesure de la charge de l’hôte. Les données des comptes des paires antérieures restent présentes. Aucune cause n’est attribuée à l’écart.

Les médianes du lien de l’étape 3 se situent entre celles de B0d (1 981,2 ms froid, 1 879,9 ms chaud) et de l’étape 2 (6 888,9 ms froid, 4 361,7 ms chaud). B0d avait un autre build du même code produit et l’étape 2 un autre démarrage de la base. La variation entre exécutions empêche d’estimer un gain produit. La fluidité générale reste non évaluée. [B0d](../ce-00/B0D-MESURES-REFERENCE.md#résultats-de-référence) · [Étape 2](B7A-PROTOCOLE-P118.md#relevé-du-19-décembre-2026)

### Geste hors agrégats

**Une observation valide sur un essai froid.** Le clic de confiance sur « Nouvelle étude » et la trame où le formulaire intersecte la fenêtre, avec `aria-expanded="true"`, ont été observés pendant `aria-busy` et avant le premier octet du POST d’installation. Le passage du clic à cette trame a pris **43,1 ms**. La visibilité correspond à l’observation DOM avec `requestAnimationFrame`. Le formulaire a été refermé sans aucun POST de création d’étude. L’installation unique a répondu `201` et a conservé les mêmes résultats de conversion et d’affichage. Le résultat porte sur ce seul geste et ne contribue à aucune médiane des séries A et B.

### Traces expurgées

- [Série A](b7a-p118-etape-3-serie-a.json), SHA-256 `406d8015ebc44a333f327e964fd63f6e7c1ed25c276cf1ffb877441a3d450f97`.
- [Série B](b7a-p118-etape-3-serie-b.json), SHA-256 `b2018655dbe1eb99df3ae211bc1fc54f951813e242aee817648e01cdac36e029`.
- [Geste hors agrégats](b7a-p118-etape-3-geste.json), SHA-256 `d86751f702ab9a93579e42ed83f1f66a9657b0ece90e1ef10a945fd6c4a30edb`.

### Vérifications séparées

La recette `studio-exemple-p118.mjs` a réussi **53 contrôles sur 53**, code Node `0`. Le test ciblé du service Studio `studio-exemple.test.ts` a réussi **6 tests sur 6**, et le test ciblé du convertisseur `p118.test.ts` **14 sur 14**. Ces contrôles se sont exécutés après les mesures. Les suites API sur base attestée restent réservées à DB-3 en CI.

Le build et le typecheck du code produit servi ont réussi lors de l’étape 2. L’étape 3 change uniquement le banc Playwright et la documentation avec ses traces. La suite générale isolée de l’étape 2 restait bloquée par des délais sur des sources hors lot, avec 14 échecs de durée pour les paquets purs et le Web et un timeout ARC-05 dans la garde simulée. Le cycle global reste ouvert. [Vérifications de l’étape 2](B7A-PROTOCOLE-P118.md#vérifications-séparées)
