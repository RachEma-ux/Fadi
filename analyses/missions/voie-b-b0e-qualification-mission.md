# Voie B · B0e · Protocole serveur sur banc CI isolé

Le visa prescrit un workflow manuel sur un runner `fadi-lourd` et un service PostGIS 16-3.4 jetable. Le fragment de traitement synthétique a été préparé sur `c17a286a53e9295a74e6b6f9cafbb09003cd815c`, tête gelée de #868 au moment du visa. Ce complément s’appuie sur le workflow introduit par #883 et renforcé par #885. Sa première exécution dans le dépôt canonique reste soumise au feu vert écrit du coordinateur. Le rapport local historique reste non qualifiant. [Plan V1, B0e](https://github.com/RachEma-ux/Fadi/blob/f1c5e890/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L60-L76) · [Visa du fragment](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7913507510) · [Workflow](https://github.com/RachEma-ux/Fadi/pull/883) · [Prévol](https://github.com/RachEma-ux/Fadi/pull/885) · [Décision sur le complément](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-7925086065) · [Rapport historique](https://github.com/RachEma-ux/Fadi/blob/f1c5e890/docs/workstreams/moteur-3d/ce-00/B0E-SERVEUR-LOCAL.md)

## Cible et lancement manuel

- GitHub Actions déclenche le workflow à la demande sur la branche principale du dépôt canonique. Le service de base de données appartient au seul job et reçoit des données de fixture. Le contrôle de cible associe le conteneur de service déclaré au numéro de run, à son label, au point de connexion de boucle locale et à la base de démonstration. Les coupures ciblent ce seul conteneur après vérification.
- Le job de prévol `b0e-secret`, sans service PostgreSQL, contrôle la présence du secret CI `B0E_POSTGRES_PASSWORD` et sa longueur minimale de 16 caractères sans en afficher la valeur. Le job du banc dépend de ce contrôle. Le secret configure le compte `postgres` du seul service jetable. Sur le runner, le shell le conserve dans une variable non exportée et transmet `B0E_POSTGRES_PASSWORD` uniquement à la commande du lanceur Node. [Prévol et transmission du secret](https://github.com/RachEma-ux/Fadi/blob/1828b672392482f988beb73592d3c4363d2c11a0/.github/workflows/b0e-serveur.yml#L13-L98)
- Le lanceur utilise `postgres` pour préparer et observer la base jetable. L’API, le travailleur terrain et l’engagement de la fixture utilisent le rôle non privilégié `fadi_app` avec un mot de passe généré pour le run. Le lanceur crée son répertoire de travail sous le répertoire temporaire du runner et conserve les handles des enfants qu’il lance. L’API écoute sur la boucle locale. Le travailleur terrain et la préparation de la fixture ont chacun leur groupe de processus. Les signaux collectifs exigent un membre identifié du groupe.
- Le banc traite exclusivement des données synthétiques. Le protocole garde les compteurs et durées agrégés dans le compte rendu CI. Les bases, volumes et répertoires de travail sont jetables. L’arrêt des enfants et le nettoyage suivent le périmètre exact du job. [Précédent des travaux manuels ou nocturnes](https://github.com/RachEma-ux/Fadi/pull/819)
- Le profil `fadi-lourd` doit disposer de `gdalinfo`, `gdal_translate`, PROJ avec le support du CRS projeté de la fixture, GNU `tar`, `gzip` et des outils Linux `ps` et `ss`. Le compte rendu relève GDAL au démarrage et la version inscrite par le traitement, ainsi que PostgreSQL et PostGIS sur la connexion attestée. Il indique la disponibilité du nombre de CPU et du plafond de mémoire du lanceur. Les plafonds cgroup propres au service PostgreSQL et aux enfants restent non évalués par le protocole.

## Séquence E1 à E5

| Essai | Stimulus et observations |
| --- | --- |
| **E1 · Démarrage** | Démarrer l’API construite sur le SHA du job. Relever le délai jusqu’au premier `/health` à 200 avec base disponible, le nombre de connexions de l’API et le `max_connections` du service. |
| **E2 · Concurrence** | Rejouer les 400 sondes `/health` historiques avec 50 en parallèle. Relever les codes, p50 et p95 descriptifs du passage, et le maximum de connexions observé durant la charge. Comparer les connexions au plafond du pool configuré. |
| **E3 · Perte et retour de la base** | Démarrer la boucle du travailleur terrain sur le volume du banc. Arrêter le service PostgreSQL du job pendant que les enfants tournent. Relever l’API à 503 et une ligne complète de tour interrompu écrite après confirmation de l’arrêt. Relancer le même service et vérifier le marqueur, la disponibilité et l’identité des processus. Chronométrer la fenêtre observable de l’indisponibilité. |
| **E4 · Arrêt propre de l’API** | Envoyer SIGTERM à l’enfant API du banc, attendre sa fin et vérifier la libération de ses connexions sur le service jetable. |
| **E5 · Arrêt brutal de l’API** | Démarrer un enfant API du même build, confirmer sa disponibilité, lui envoyer SIGKILL et vérifier la libération de ses connexions. Relancer un enfant et relever le retour de `/health`. |

Pour le travailleur, relever les transitions avant la coupure, pendant l’indisponibilité et après le retour de la base. Le volume vide exerce d’abord la boucle et son lien à PostgreSQL. Après la reprise et avant E4, le lanceur dépose la fixture dans le service terrain natif. L’import vérifie le même marqueur dans le volume et en lecture sur la base avec le rôle `fadi_app`. La boucle `--continu` traite la version. La preuve exige la version `revue`, la ligne de dérivés `termine` à 100 %, l’original archivé et les COG altitude, pente et ombrage, avec tailles et SHA‑256 relus sur le volume. La fixture reste synthétique et ne passe en publication à aucune étape.

Les mesures comprennent les connexions par service, les compteurs CPU et E/S, la mémoire échantillonnée et les sondes API entourées par deux lectures du même traitement en cours. Si la fenêtre de calcul échappe à l’échantillonnage, la mesure correspondante reste « non évaluée » avec son motif. Les délais de garde protègent le banc. Les attentes portent sur les états constatés avant échéance. Les durées, le profil et les tailles d’échantillons restent descriptifs.

## Fixture reproductible hors base

La fixture réutilise le témoin TER-03, un plan en EPSG:2056 avec un trou NoData. Le profil du banc agrandit la grille à 1 280 × 960 cellules et conserve le relief borné. Les paramètres décrivent exclusivement un cas de test. Le manifeste donne le repère, les dimensions, les octets et les SHA‑256 du TIFF et de sa fiche.

Depuis la racine du fragment, après installation des dépendances verrouillées, générer l’archive et rejouer les dérivés sans PostgreSQL. Le répertoire cible de `generer` doit être neuf. L’archive ne contient que les trois fichiers produits par le générateur.

```bash
umask 077
preuve=$(mktemp -d)
node --import tsx scripts/validation/b0e-fixture-terrain.ts generer "$preuve/fixture"
node --import tsx scripts/validation/b0e-fixture-terrain.ts essai-gdal "$preuve/fixture"
node --import tsx scripts/validation/b0e-fixture-terrain.ts archiver "$preuve/fixture"
(cd "$preuve" && sha256sum fixture.tar.gz > SHA256SUMS && sha256sum -c SHA256SUMS)
```

Le lanceur régénère et archive ces entrées sur le runner avec la même commande. Il consigne les tailles et empreintes du manifeste et de l’archive dans le résumé du run et exige que les octets et le SHA‑256 de l’original engagé correspondent à ceux du TIFF du manifeste. Le relevé de qualification rapproche le SHA‑256 de l’archive du run de l’archive durable remise dans #847. Le test hors base valide l’original et les dérivés GDAL. Les transitions PostgreSQL, l’exécution E1–E5 et les mesures concurrentes s’établissent sur le banc autorisé. [Archive de référence](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7914658631)

Les tests purs de `node --test scripts/validation/b0e-attente.test.mjs scripts/validation/b0e-charge-terrain.test.mjs` vérifient l’échéance, l’annulation et les preuves d’intégrité et de chevauchement. Ils utilisent des doubles SQL et des processus locaux sous Linux.

## Compte rendu et qualification

Le compte rendu rattache les observations et les résultats E1–E5 au SHA du job, aux versions PostgreSQL/PostGIS réellement observées et au profil de runner. Il indique les écarts et les cas non joués. Le banc CI laisse la préproduction « non évaluée ». Les observations de préproduction relèvent d’un relevé séparé, en lecture seule, par l’opérateur désigné. La qualification des artefacts terrain et la décision de support sont traitées dans leurs lots B6d et B6e. [Relevé demandé à l’exploitation](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7913750904) · [Contrat B6](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805)
