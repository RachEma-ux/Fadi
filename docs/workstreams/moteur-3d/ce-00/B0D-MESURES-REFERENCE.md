# B0d · Mesures de référence Studio sur l’exemple P.118

## Protocole établi avant les essais

Ce premier relevé couvre la référence Studio de l’option A. Il établit une série reproductible sur le banc Cloud disponible. La comparaison avant/après du pilote complet demande une seconde version mesurée sur le même protocole. [Mandat et visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871432880) · [Fiche B7a](../../../../analyses/missions/voie-b-lot-7a-mission.md)

Le banc initial `e74fbc0f` a passé cinq paires. Il ajoutait une copie au même compte avant chaque essai. Les octets transférés ont progressé avec l’accumulation des copies dans les deux profils. Cette série exploratoire est conservée à part. Le protocole ci-dessous fixe la composition du compte avant la série de référence.

| Élément | Profil retenu avant la mesure |
| --- | --- |
| Code produit | `main@77c9e5a9a13d87a359eedcf8555fc2729e7969b1`. La branche B7a ajoute le protocole et son banc. Le SHA exécuté et la commande sont relevés avec la série. |
| Appareil | VM Codex Cloud x86_64, Debian 13, Intel Xeon Platinum 8370C exposé à la VM, quota CPU de 4 et limite mémoire de 16 Gio relevés par cgroup. Mesures représentatives de ce banc uniquement. |
| Navigateur et application | Chromium système `156.0.8078.79` headless, Playwright `1.56.0`, fenêtre de 1 280 × 900. Node `v24.22.3`. Web et API bâtis avec les dépendances verrouillées. Consigner les versions effectives et le mode de rendu observé. |
| Réseau et base | HTTP sur boucle locale, même origine Web/API, sans émulation réseau. PostGIS 16-3.4 en profil neuf dédié. Le serveur et sa base restent démarrés pendant toutes les paires. Le cache du serveur et le cache de PostgreSQL sont « non évalués ». |
| Données et droits | Exemple pédagogique public `p118-exemple-complet`, copie de travail propriétaire sans étude. Authentification dans le profil local de recette. Les deux fichiers P.118 et leurs empreintes SHA-256 sont dans la fiche B7a. Le rapport Studio fournit sa propre version et son empreinte. Seuls les compteurs, temps et empreintes sont conservés. |

### Série et étapes

1. Pour chaque paire, créer un compte de recette neuf, importer l’exemple public et préparer ses deux copies sans étude par API avant le premier passage. Réutiliser l’état d’authentification sans précharger les ressources Web dans le nouveau contexte de mesure. Armer les observations réseau et Workers avant la navigation et les tâches longues avant le clic d’installation. Vérifier l’absence d’étude avant le déclenchement de chaque installation.
2. Exécuter **cinq paires ordonnées froid puis chaud**, sans essais concurrents. Pour chaque paire, créer un contexte Chromium neuf pour la première copie. Ouvrir la seconde dans le même contexte après l’essai froid. Les états froid et chaud décrivent le profil navigateur à l’entrée dans Studio. La première navigation peut déjà peupler des caches avant le clic. Les ratios de cache sont des observations, pas des paramètres supposés.
3. À chaque passage, attendre le bouton « Charger l’exemple Studio P.118 ». Installer les observateurs de l’interface et de la réponse avant le clic. Relever clic → premier état visible observé, clic → réponse d’installation et clic → étude disponible. Ouvrir ensuite l’étude puis la variante RDC et relever séparément son affichage. Reporter « non évaluée » pour toute mesure indisponible ou impossible à attribuer au scénario.
4. Relever le pic de Workers dédiés observables côté page, les tâches longues du document, la mémoire JS que le navigateur expose et les indicateurs de cache du navigateur (requêtes, octets encodés, réponses du service worker ou du cache lorsqu’identifiables). Étiqueter le périmètre et la fenêtre de mesure de chaque compteur. L’occupation mémoire système, serveur et GPU reste « non évaluée » tant qu’elle n’est pas mesurée. Un délai injecté ou une action témoin purement synthétique appartient à une série distincte.

### Critères de recevabilité

- Vérifier la référence protégée, la copie sans étude avant l’appel, la réussite de l’installation, les six variantes, la version et l’empreinte du rapport, et le rendu du RDC. Une paire incomplète est conservée avec son motif et ne contribue pas aux statistiques de durée des paires conformes.
- Pour chaque scénario, publier l’effectif, la médiane et l’étendue des valeurs disponibles. Le p95 de cinq observations est trop instable pour servir de critère et reste « non évalué ». Aucun budget de latence ni objectif de gain n’est fixé pour cette première série. Les gestes dont la latence pendant l’installation ne peut pas être vérifiée restent « non évalués ».
- Citer l’heure et le SHA de la série, les versions, la commande et les écarts au protocole. Les traces brutes expurgées ne contiennent ni géométrie, ni annexes, ni identifiants de compte, de projet ou de session. Le banc mesure le parcours fonctionnel. Les suites API qui exigent DB-3 restent en CI.


## Relevé du 19 décembre 2026

La série de référence a terminé à **17 h 42 min 06 s UTC**. Le protocole et le banc ont été figés au commit `21e5496f28addac18373d353a4a99ccf124b07b2`. Le Web et l’API étaient bâtis depuis `3394bea5b0342ef6df3d18c2b3e4fa4eb97b6d6c`, dont le code produit est celui de `77c9e5a9a13d87a359eedcf8555fc2729e7969b1`. Le banc utilisait Chromium `156.0.8078.79` headless, Playwright `1.56.0`, Node `24.22.3`, PostgreSQL `16.4` et PostGIS `3.4.3`. L’application locale servait le build Web sur la même origine que l’API.

Depuis la racine au SHA du banc, démarrer le profil jetable avec `MAIL_TRANSPORT=console`. `API_LOG` désigne le journal privé que l’aide d’inscription lit pour activer les comptes de recette. Le JSON est écrit à l’extérieur du dépôt.

```sh
serie_sha=$(git rev-parse HEAD)
test "$serie_sha" = 21e5496f28addac18373d353a4a99ccf124b07b2 && \
  env -u MAILPIT_URL BASE_URL=http://127.0.0.1:3001 \
  CHROMIUM_PATH=/usr/bin/chromium B0D_SHA="$serie_sha" \
  API_LOG=/chemin/prive/recette-mail.jsonl OUT=/chemin/hors-depot/serie-02.json \
  node apps/web/e2e/studio-mesures-p118.mjs
```

### Résultats de référence

Les **5 paires sur 5** sont valides. Chaque passage a émis une requête d’installation, reçu `201`, présenté six variantes et affiché un premier mur SVG au RDC. La conversion a donné la version `2` et l’empreinte `e84e96bcfe7e` dans les dix passages. L’occupation `aria-busy` a été observée 5 fois à froid et 5 fois à chaud. Aucune erreur de page signalée.

Chaque cellule indique la médiane [minimum–maximum], avec cinq observations pour chaque profil.

| Mesure | Froid | Chaud |
| --- | ---: | ---: |
| Clic → premier retour visible, ms | 10,3 [4,9–29,0] | 7,2 [4,2–12,5] |
| Clic → fin de la réponse d’installation côté navigateur, ms | 1 897,9 [1 769,0–2 092,5] | 1 784,1 [1 326,1–2 126,2] |
| Clic → lien de l’étude visible, ms | 1 981,2 [1 891,2–2 228,0] | 1 879,9 [1 407,8–2 232,9] |
| Ouverture du RDC → premier mur SVG visible, ms | 1 757,0 [1 437,8–1 838,6] | 1 754,3 [1 382,1–1 862,1] |
| Tâches longues chevauchant l’installation, nombre | 1 [0–1] | 1 [1–1] |
| Tâches longues chevauchant l’installation, durée totale en ms | 61 [0–102] | 65 [55–76] |
| Requêtes observées au relevé après le lien | 17 [17–19] | 17 [17–17] |
| Requêtes terminées au relevé après le lien | 16 [16–19] | 17 [16–17] |
| Octets encodés des requêtes alors terminées | 5 043 247 [4 879 107–5 044 418] | 681 983 [680 818–681 983] |
| Réponses identifiées comme issues d’un cache navigateur par CDP | 0 [0–0] | 0 [0–7] |
| Réponses via le service worker | 0 [0–2] | 9 [9–9] |
| Maximum simultané de Workers dédiés observables dans la page | 0 [0–0] | 0 [0–0] |
| Tas JS utilisé avant le clic, octets | 21 043 104 [11 755 652–25 919 960] | 24 305 524 [16 500 824–25 526 188] |
| Tas JS utilisé après le lien, octets | 27 828 412 [15 443 924–32 612 496] | 35 198 140 [34 854 688–35 304 836] |

### Périmètre et traces

- Les observateurs DOM et `requestAnimationFrame` relèvent la première occasion d’observer l’état à l’écran. Resource Timing mesure la réponse jusqu’au navigateur. Le délai du premier mur est chronométré par Playwright à partir de la navigation directe vers la variante RDC. Le rendu complet, la latence d’un geste pendant l’installation et le temps de traitement serveur isolé restent non évalués.
- Les compteurs CDP couvrent la cible de page jusqu’au relevé après le lien. Des requêtes pouvaient encore être en vol. Les réponses issues d’un cache et celles via le service worker peuvent se recouvrir. Le service worker contrôlait déjà la page au relevé du premier passage froid et contrôlait celle des cinq passages chauds. Le compte conserve ses trois projets pendant la paire, avec une étude déjà installée dans la première copie au moment du second passage. Le serveur et la base restent communs. Cette série ordonnée associe ordre, état d’installation et cache navigateur, sans estimer la contribution de chacun.
- Les deux instantanés du tas JS ne mesurent ni le pic ni la rétention. Les Workers hors de la cible de page, la mémoire système, serveur et GPU, les caches serveur et PostgreSQL, le mode de rendu 3D, le p95 et les gains produit restent non évalués. La série concerne ce seul appareil et l’option A. Le visa B0d couvre cette référence. La qualification Q des autres appareils et données et les autres scénarios CE-00 restent à établir.
- [Série exploratoire 01](b0d-p118-serie-01-exploratoire.json), terminée à 17 h 38 min 12 s UTC au SHA `e74fbc0f6eaff6be66fcb90d59287abef6c219ca`. Les octets ont progressé de 4 437 819 à 9 118 310 à froid et de 2 498 338 à 7 341 810 à chaud sur un compte accumulant les copies. Les statistiques de référence excluent cette série. SHA-256 `cae1b1e856180f413903c61916e49be95710ce6ef7803760c919e211ebbc6234`.
- [Série de référence 02](b0d-p118-serie-02-reference.json), SHA-256 `f04174e93b5e77ef64baa39a2ee2c446245c866391479aa406fdf54cf478ea74`. Les deux JSON ont été relus pour vérifier qu’ils contiennent uniquement les mesures, les labels publics du protocole, les versions et les empreintes.

Claude a visé cette série B0d le 19 décembre 2026. La recette fonctionnelle Studio P.118 complète a réussi ses 53 contrôles sur le banc jetable. Les tests ciblés API et Atelier ont réussi respectivement 6 et 14 contrôles. [Visa B0d](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872516591)
