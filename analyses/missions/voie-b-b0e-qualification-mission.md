# Voie B · B0e · Protocole serveur sur banc CI isolé

Le visa prescrit un workflow manuel sur un runner `fadi-lourd` et un service PostGIS 16-3.4 jetable, sur la base `f1c5e890`. Le fragment de workflow est séparé du lot B6a/B6b. Le rapport local historique reste non qualifiant. [Plan V1, B0e](https://github.com/RachEma-ux/Fadi/blob/f1c5e890/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L60-L76) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805) · [Rapport historique](https://github.com/RachEma-ux/Fadi/blob/f1c5e890/docs/workstreams/moteur-3d/ce-00/B0E-SERVEUR-LOCAL.md)

## Cible et lancement manuel

- GitHub Actions déclenche le workflow à la demande sur la branche principale du dépôt canonique. Le service de base de données appartient au seul job et reçoit des données de fixture. Le contrôle de cible associe le conteneur de service déclaré au numéro de run, à son label, au point de connexion de boucle locale et à la base de démonstration. Les coupures ciblent ce seul conteneur après vérification.
- Le lanceur crée son répertoire de travail sous le répertoire temporaire du runner. Il conserve les handles des enfants API et travailleur qu’il lance. L’API écoute sur la boucle locale. Les processus applicatifs accèdent à la base de fixture avec un rôle non privilégié après la préparation administrative de cette même base.
- Les identifiants sont ceux de la fixture. Le protocole utilise les services du job et garde les compteurs et durées agrégés dans le compte rendu CI. Les bases, volumes et répertoires de travail sont jetables. L’arrêt des enfants et le nettoyage suivent le périmètre exact du job. Aucun accès de préproduction ni secret du dépôt ne fait partie du protocole. [Précédent des travaux manuels ou nocturnes](https://github.com/RachEma-ux/Fadi/pull/819)

## Séquence E1 à E5

| Essai | Stimulus et observations |
| --- | --- |
| **E1 · Démarrage** | Démarrer l’API construite sur le SHA du job. Relever le délai jusqu’au premier `/health` à 200 avec base disponible, le nombre de connexions de l’API et le `max_connections` du service. |
| **E2 · Concurrence** | Rejouer les 400 sondes `/health` historiques avec 50 en parallèle. Relever les codes, p50 et p95 descriptifs du passage, et le maximum de connexions observé durant la charge. Comparer les connexions au plafond du pool configuré. |
| **E3 · Perte et retour de la base** | Démarrer la boucle du travailleur terrain sur le volume du banc. Pendant que les enfants tournent, arrêter le service PostgreSQL du job, constater l’état dégradé de l’API et la réaction du travailleur, puis relancer le même service. Vérifier que le marqueur de fixture et la disponibilité reviennent, ainsi que l’identité et l’état des processus. Chronométrer la fenêtre observable de l’indisponibilité. |
| **E4 · Arrêt propre de l’API** | Envoyer SIGTERM à l’enfant API du banc, attendre sa fin et vérifier la libération de ses connexions sur le service jetable. |
| **E5 · Arrêt brutal de l’API** | Démarrer un enfant API du même build, confirmer sa disponibilité, lui envoyer SIGKILL et vérifier la libération de ses connexions. Relancer un enfant et relever le retour de `/health`. |

Pour le travailleur, relever les transitions avant la coupure, pendant l’indisponibilité et après le retour de la base. Le volume vide exerce la boucle et son lien à PostgreSQL. Il faut une fixture de traitement pour mesurer CPU, mémoire et E/S pendant un calcul GDAL. Les durées historiques fixent le scénario de comparaison, sans constituer des objectifs de performance.

## Compte rendu et qualification

Le compte rendu rattache les observations et les résultats E1–E5 au SHA du job, à la version PostgreSQL/PostGIS réellement observée et au profil de runner. Il indique les écarts, les cas non joués et la distinction entre un rapport d’essai local CI et une qualification complète. Le lancement sur le runner lourd et le verdict de qualification restent à constater. La qualification des artefacts terrain et la décision de support sont traitées dans leurs lots B6d et B6e. [Contrat B6](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805)
