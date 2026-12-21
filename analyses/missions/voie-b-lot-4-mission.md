# Voie B · B4 / CE-04 · Worker commun OCCT navigateur

Branche `codex/voie-b-lot-4`, base `main@b1c093759feb1aeddfd07e458f213e3c65e13143`. Première tranche visée de la mutualisation OCCT Atelier/Studio. Le plan V1 place B4 après B2. B2/B3 sont fusionnés par #756, C05 et Manifold par #770, et le jalon des exports B5 par #753. La tranche du client commun est à cadrer après les preuves de compatibilité des Workers. [Plan V1, §3](../concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#3-voie-b--compute-engine) · [Plan B4](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875468963) · [Visa B4](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251)

## Tranche et fichiers

| Périmètre | Travail |
| --- | --- |
| `apps/web/src/lib/calcul/` | Extraire l’initialisation à la demande et l’exécution communes d’OCCT dans le Worker. Un noyau par Worker actif, avec nouvelle tentative d’initialisation après un échec de chargement. Appliquer les frontières de l’ADR Compute. |
| `apps/web/src/modules/atelier/nouveau/exact/exact.worker.ts` | Conserver le point d’entrée, le format des réponses et le message STEP avec pose. Les délais, la relance bornée et l’URL de remplacement restent portés par le client existant. |
| `apps/web/src/modules/studio/exact/noyau-exact.worker.ts` | Conserver le point d’entrée, l’enveloppe de réponse et le suivi EX-062. Le client Studio conserve le réarmement explicite, l’annulation et le traitement des résultats périmés. |
| Tests et continuité | Ajouter un témoin du dispatch STEP Atelier et caractériser les deux adaptateurs. Consigner les preuves dans le suivi moteur-3d. |

Le WASM distribué, son chargement après entrée dans l’outil, l’URL de remplacement et la notice LGPL restent ceux de D-177. Les familles Manifold, l’API Studio et les imports STEP serveur conservent leur périmètre actuel. Cette tranche navigateur utilise les modèles et valeurs existants. Les durées et gains absents restent non évalués. [ADR Compute](../../docs/continuity/decisions/ADR-COMPUTE-01.md) · [D-177](../../docs/atelier/decisions.md)

## Validation

- Vérifier chargement concurrent initial, reprise après échec de chargement, opération exacte et export STEP avec pose. Vérifier la réponse historique Atelier et la télémétrie Studio, y compris le cas Resource Timing indisponible.
- Rejouer `moteur-exact.test.ts`, `client-exact.test.ts`, `ac006-echec-occt.test.ts`, `specification-redemarrage.test.ts`, `licence-occt.test.ts` et les tests du découpage des morceaux. Les recettes `p2-noyau-exact.mjs` et `studio-exact.mjs` vérifient les parcours existants. Leur export STEP par l’API est distinct du témoin du message STEP du Worker Atelier.
- Vérifier les frontières, le build et le typecheck, les suites locales, la distribution distincte du WASM et la notice via `controle-licence-occt.mjs`, puis la fusion d’essai contre main. Les suites avec base attestée sont réservées à DB-3 en CI. La remise du patch comporte le verdict des contrôles. Point à 23 h 40 et patch à 00 h 40, heure de Zurich. [Échéances et visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251)

## Contrôles de la tranche

Les preuves d’exécution portent sur le commit de code `660412f2f7a45c914247b6d4b8ba7af2a89602f4`, dans un worktree issu de `main@b1c09375`.

| Contrôle | Verdict |
| --- | --- |
| Frontières, build Web/API, typecheck | Verts. La fusion d’essai avec `origin/main@f9320e12` et la vérification de continuité ont réussi. L’écart sur main entre les deux références concerne le workflow de matrice. |
| Tests ciblés OCCT et chargement | 74 réussis dans 13 fichiers avant la construction du WASM. Le test de l’artefact distribué a ensuite été exercé avec les autres tests de licence. La reprise de la suite de licence compte 5/5. |
| Distribution D-177 / TR-EX-096 | Contrôle autonome vert, 15/15. Un seul `occt-wasm` 5.6.1, SHA-256 `8ef471045ff9ce681a425462ab0e0c036423a105bc5ffceca49f2a0368263d68`, identique au paquet, hors bundle initial et précache. Notice et texte LGPL servis. Une invocation redondante a affiché les 15 succès puis a été interrompue car le processus ne rendait pas la main. |
| Recettes exactes sur le build du commit | `p2-noyau-exact.mjs` 14/14 et `studio-exact.mjs` 27/27, chacun avec code 0. Exécution séquentielle sur une application de boucle locale et PostgreSQL/PostGIS jetable. |
| Paquets purs/Web et garde locale | 7 684 réussis, 9 échecs liés aux délais et 3 cas que le dépôt ignore déjà. Garde sans base 253/253. |
| Tests API avec base attestée | Réservés à DB-3 dans la CI. Le cycle global reste ouvert. |

### Rejeu des neuf échecs sur la base de départ

Le checkout témoin est détaché sur `main@b1c093759feb1aeddfd07e458f213e3c65e13143`, avec le même verrou npm et sans compilation, recette ni autre suite concurrente. Les neuf cas ont été rejoués un par un avec les délais du dépôt, puis dans la même suite pure/Web que la branche. Les fichiers des neuf tests sont inchangés sur la branche B4.

| Fichier | Test en échec sur la branche | Rejeu ciblé sur main | Suite pure/Web sur main |
| --- | --- | --- | --- |
| `packages/atelier-model/src/studio/courbes.test.ts` | Studio — courbes : corrections de revue (#195) > budget d'écriture des extrusions de polylignes fermées : refus au-delà, révision existante lisible | Réussi | Échec reproduit |
| `packages/planche-model/src/effiler-loft-l22.test.ts` | L22 — revue de #135 : estimation comptée une fois, capuchons du loft > effilement tordu : 4 sommets × 125 tronçons = 1 008 triangles avec capuchons — accepté au plafond 1 008, refusé à 1 007 | Réussi | Échec reproduit |
| `packages/planche-model/src/revolution-l10d.test.ts` | R-01 — rectangle décalé de l'axe, +360° (EX-RV-01, 02) > toutes les parois sont posées, quels que soient le décalage et la résolution (ordonnées au bruit flottant près) | Réussi | Échec reproduit |
| `packages/sandbox-planche-model/src/echanges-menu.test.ts` | menu de la Planche — insertion > cas 4, étape 7a : construction quasi linéaire, hors du modèle, progression par paquets, puis pose | Réussi | Réussi dans la suite |
| `packages/sandbox-planche-model/src/inflate.test.ts` | Décompression deflate (FlateDecode) > zlib et deflate brut, blocs stockés, fixes et dynamiques, répétitions longues ; flux malformé refusé | Échec reproduit | Échec reproduit |
| `packages/sandbox-planche-model/src/revolution-l10d.test.ts` | R-01 — rectangle décalé de l'axe, +360° (EX-RV-01, 02) > toutes les parois sont posées, quels que soient le décalage et la résolution (ordonnées au bruit flottant près) | Réussi | Échec reproduit |
| `packages/geodata-model/src/colorgram/colorgram-proprietes.test.ts` | Colorgram — propriétés > invariants tenus sur 12 séquences aléatoires de 80 opérations, et rejeu déterministe | Réussi | Échec reproduit |
| `apps/web/src/modules/sandbox/planche/hote-extensions.test.ts` | fichiers en flux et délai (protocole 1.1) > le temps que la Planche passe à servir une demande ne compte pas dans le délai de la commande | Réussi | Réussi dans la suite |
| `apps/web/src/modules/studio/planche2d/accrochage-departage.preuves-c.test.ts` | départage identique quel que soit l'ordre de l'index (EX-053) > toutes les permutations d'insertion dans l'index incrémental : mêmes candidats, même ordre, même retenu que l'oracle linéaire | Réussi | Échec reproduit |

Le rejeu ciblé a reproduit le timeout du test de décompression et les huit autres cas ont réussi. La suite de base a reproduit **sept des neuf échecs** de la branche. Elle totalise 7 673 réussis, 14 échecs et 4 cas ignorés par ses conditions existantes. La licence sur artefact fait partie des cas conditionnés au build absent du témoin. Les deux cas restants de la branche ont réussi dans les deux formes de rejeu de ce témoin. Le cycle global reste ouvert.

Un second passage des suites Sandbox et Web sur la même base a donné Sandbox, 2766 réussis, 2 échecs et 1 ignorés, puis Web, 2124 réussis, 3 échecs et 2 ignorés. Le cas de progression du menu d’insertion a réussi. Le cas de délai du protocole 1.1 de la Planche a réussi. Deux des neuf échecs de la branche restent sans reproduction sur la base.

La fusion d’essai de livraison avec `origin/main@df56a1d161069320d51f6e90efa7c9fe13ffbdeb` a également réussi.

## B4 / CE-04 · Tranche 2 · Client OCCT commun

### Objectif et dépendances

Proposer un transport OCCT commun aux clients navigateur Atelier et Studio. B4 reste le lot CE-04 du plan V1, dépendant de B2, avec l’OCCT et le Manifold dans leur périmètre respectif. La refonte de cette tranche repose sur le Worker OCCT commun intégré à `94b483c090ff6e6595130f43e5b0718b4d799b86`. Charge proposée M pour cette tranche du lot B4 de charge L. Périmètre visé par Claude. [Visa tranche 2](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877432899) · [Base intégrée](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877498590)

### Partage proposé

Créer `apps/web/src/lib/calcul/occt-client.ts` pour la mécanique présente dans les deux clients. Une instance de transport par client, des identifiants croissants indépendants du remplacement du Worker, une table des attentes avec délai par demande, le routage des événements du Worker courant et la résolution ou le rejet avec nettoyage du minuteur. Le transport reçoit le Worker, l’enveloppe et les fonctions de réaction de la façade. L’envoi utilise l’enveloppe plate actuelle et lit à chaque message la préférence de remplacement du binaire depuis la façade. Même ordre synchrone de traitement et de notification, sans continuation asynchrone supplémentaire.

Conserver les fabriques `new Worker(new URL(..., import.meta.url))`, leur déclenchement, les transitions d’état et l’arrêt du Worker dans leurs façades. Le transport neutre n’importe ni les modules Atelier/Studio, ni le noyau Worker, ni le paquet OCCT. L’hôte B2 `hote-worker.ts` conserve son enveloppe avec `charge`, sa validation EX-063 et son rejeu des demandes restantes à l’annulation. Les clients OCCT gardent leur enveloppe plate, leur suivi Studio et leurs règles d’arrêt actuelles. [ADR-COMPUTE-01](../../docs/continuity/decisions/ADR-COMPUTE-01.md#5-emplacements-et-frontières) · [D-177 et décisions Atelier](../../docs/atelier/decisions.md) · [Spécification de redémarrage](../../docs/studio/SPEC-REDEMARRAGE-NOYAU-EXACT.md)

| Façade | Comportements à préserver |
| --- | --- |
| `apps/web/src/modules/atelier/nouveau/exact/moteur-exact.ts` | Premier chargement au choix de l’outil, état et abonnements actuels. Une seconde demande de chargement reçoit une promesse résolue lorsque le premier chargement est en cours. Aperçu et STEP avec pose optionnelle, sans attente préalable imposée par le client. Erreurs historiques, délais distincts, arrêt et rejet groupé sur panne, réponse illisible ou délai. Recréation à la prochaine demande jusqu’au plafond existant de trois échecs consécutifs. Le code remet le compteur à zéro sur une réponse corrélée, y compris une erreur de calcul qui rejette seulement sa demande. La formulation S5 sur la « réponse réussie » mérite un arbitrage séparé si elle doit évoluer. |
| `apps/web/src/modules/studio/exact/client-exact.ts` | Promesse de chargement partagée et barrière avant opération. `ErreurTache`, états, compteurs et publication des instantanés, suivi EX-062 accepté pour le Worker courant même en l’absence d’attente associée. Refus après panne jusqu’à la relance explicite, rejet de toutes les attentes et aucun rejeu en cas d’annulation, recréation à la prochaine demande après annulation ou libération sans panne comptée. Ordonnanceur à une place sans reprise automatique, PERF-07 et péremption avant engagement restent dans Studio. |
| Contrats communs | Délais existants de 300 000 ms pour le chargement et 120 000 ms pour une opération, avec les options Studio actuelles. Conserver en place les valeurs littérales et les messages relus par la spécification S1–S6, les codes et exports publics, l’ordre des notifications et le traitement des réponses tardives. Binaire OCCT unique chargé à la demande, notice LGPL et URL de remplacement D-177. Manifold, Worker de tranche 1, API, modèle, stockage de projet et CI restent hors périmètre de modification. |

### Fichiers et ordre de réalisation proposé

1. Épingler les invariants observables sur la tête intégrée aux côtés des tests Atelier `moteur-exact.test.ts` et Studio `client-exact.test.ts`. Couvrir réponses hors ordre, identifiant sans attente et événements d’un Worker arrêté, avec contrôles distincts pour la télémétrie Studio. Vérifier la remise à zéro après erreur de calcul Atelier et le rejet simultané de deux attentes sans rejeu sur annulation Studio. Vérifier le `messageerror` de Studio et, si l’ordre de notification est délégué, la publication avant l’envoi et après traitement.
2. Ajouter `apps/web/src/lib/calcul/occt-client.ts` et son test ciblé. Tester la corrélation, le nettoyage des délais et l’indépendance des deux instances avec Workers factices et horloge contrôlée. Brancher successivement les deux façades, sans modifier les Worker ni les contrats historiques. Un arrêt de Worker ne doit pas permettre à ses réponses ni à ses minuteurs de toucher la génération suivante. Revue parallèle des adaptateurs et vérification transversale par un agent superviseur.
3. Actualiser cette fiche et le suivi `docs/workstreams/moteur-3d/{STATUS,HANDOFF,TASKS}.md` au checkpoint de livraison. Garder la branche locale de la tranche 1 telle que livrée et prendre le commit intégré indiqué par Claude comme base de la branche courte de tranche 2.

### Contrôles du futur patch

- Rejouer les tests clients et Workers des deux modules et `occt-worker.test.ts`, `ac006-echec-occt.test.ts`, `booleen-session.test.ts`, `specification-redemarrage.test.ts`, `licence-occt.test.ts` et les tests de chargement, de duplication et de carte des morceaux. Garder les assertions et libellés référencés par S1–S6. Ajouter un témoin des messages STEP côté client Atelier avec et sans pose, et de l’URL de remplacement transmise par chaque façade. Le test Worker vérifie déjà le dispatch STEP avec pose. La recette P2 contrôle séparément le STEP de l’API.
- Construire avec `npm run build`, puis `npm run typecheck` et le contrôle des frontières. Vérifier `apps/web/dist/chargement.json`, le test de licence sur l’artefact réel et `node apps/web/scripts/controle-licence-occt.mjs apps/web/dist`. Contrôler le WASM séparé et absent du chargement initial et du précache, la version identique au paquet et la disponibilité de la notice LGPL. Les durées et gains sans mesure restent non évalués.
- Jouer en séquence sur le build du lot, dans un environnement jetable, `apps/web/e2e/p2-noyau-exact.mjs` et `apps/web/e2e/studio-exact.mjs`. Attendre leurs contrôles historiques de démarrage, calcul, STEP, reprise, péremption, EX-062, 50 cycles Studio et version/licence. Rejouer `studio-chargement.mjs` si la carte de morceaux ou le démarrage l’exige.
- Suite pure/Web et garde DB locale, puis `npm test` complet avec DB-3 en CI pour les suites qui exigent une base attestée. Vérifier le rapport avec `--db3-actif` en CI pour constater que ces suites ont effectivement tourné. Consigner commit, versions, codes de sortie et comptes. Identifier chaque échec par fichier et test, rejouer le cas isolé sur la base intégrée et, si utile, dans la même suite sur la base. Les neuf échecs observés en tranche 1 fournissent des témoins historiques, dont sept reproduits sur sa base et deux sans reproduction. Aucun assouplissement des assertions et aucun statut global vert tant qu’un contrôle requis reste rouge ou non exécuté. [Verdict tranche 1](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7876742103)
- Faire la fusion d’essai contre `origin/main`, annuler la fusion après contrôle, vérifier la continuité et rejouer le cycle après toute résolution effective de conflit. Joindre le verdict exact à la remise technique. Réserver l’annonce de PR prête au cycle complet vert et aux autorisations requises.

### Exécution et preuves de la tranche 2

Commit de code contrôlé `d62a4de3f1d9307a47deb4bd36563af48bc6322e`, base intégrée `94b483c090ff6e6595130f43e5b0718b4d799b86`.

- Build Web/API et typecheck verts sur le commit de code. Frontières vérifiées sur 2 970 fichiers et 16 151 imports. Le build API fait partie de la commande racine.
- Les 27 contrôles des deux façades ont réussi avec leurs sources de départ avant l’extraction, ainsi que les deux tests du nouveau transport. Sur la tranche branchée et construite, 95 tests ciblés passent dans 16 fichiers, y compris la licence vérifiée sur l’artefact réel.
- Contrôle D-177 autonome 15/15 et vérification de la carte de morceaux verte. Binaire OCCT 5.6.1 unique, inchangé par rapport au paquet, SHA-256 `8ef471045ff9ce681a425462ab0e0c036423a105bc5ffceca49f2a0368263d68`. L’artefact distribué est séparé, absent de l’entrée et du précache. Notice et texte LGPL servis.
- `p2-noyau-exact.mjs` 14/14 et `studio-exact.mjs` 27/27, chacun code 0. Recettes en séquence sur les artefacts du commit, Chromium 156.0.8078.79, application de boucle locale et PostgreSQL 16.4 / PostGIS 3.4.3 jetables.
- `npm test` local abouti avec code 1 après un premier passage interrompu par la reconnexion de l’environnement. Les paquets purs et Web comptent 7 750 réussites, 6 échecs de délai dans des fichiers de test hors lot et 3 cas ignorés par le dépôt. Web seul compte 2 148 réussites et aucun échec. Les six cas sont détaillés ci-dessous.
- API lors de ce passage. 1 383 tests réussis et un échec de mode de fichier sous le masque local `0077`. Le rejeu de `src/lib/mailer/capture.test.ts` sous `0022` est vert, 4/4, sans changement de source. Les 42 suites demandant une base ont été refusées à l’initialisation par la garde `TARGET_REQUIRED`. La garde simulée passe à 253/253. Ces suites API avec base restent à attester en CI DB-3.
- Fusion d’essai réussie puis annulée avec `origin/main@7361c5696096ae6d40043f33cb3ce4bc38387873`. La continuité est verte, avec 8 tests du contrôle réussis. Le cycle global reste ouvert.

#### Rejeu des six échecs sur la base intégrée

Les six tests sont arrivés au délai Vitest de 5 000 ms sur la branche. Le témoin détaché est `94b483c090ff6e6595130f43e5b0718b4d799b86`, avec le même verrou npm et les délais du dépôt. Chaque test a d’abord été rejoué isolément, puis les suites pures et Web ont été lancées sans compilation, recette ni autre suite concurrente.

| Fichier | Test | Rejeu isolé | Suite sur la base |
| --- | --- | --- | --- |
| `packages/atelier-model/src/studio/courbes.test.ts` | Studio — courbes : corrections de revue (#195) > budget d'écriture des extrusions de polylignes fermées : refus au-delà, révision existante lisible | Réussi | Échec reproduit |
| `packages/planche-model/src/effiler-loft-l22.test.ts` | L22 — revue de #135 : estimation comptée une fois, capuchons du loft > effilement tordu : 4 sommets × 125 tronçons = 1 008 triangles avec capuchons — accepté au plafond 1 008, refusé à 1 007 | Réussi | Aucun échec signalé |
| `packages/sandbox-planche-model/src/echanges-menu.test.ts` | menu de la Planche — insertion > cas 4, étape 7a : construction quasi linéaire, hors du modèle, progression par paquets, puis pose | Réussi | Échec reproduit |
| `packages/sandbox-planche-model/src/inflate.test.ts` | Décompression deflate (FlateDecode) > zlib et deflate brut, blocs stockés, fixes et dynamiques, répétitions longues ; flux malformé refusé | Réussi | Échec reproduit |
| `packages/sandbox-planche-model/src/revolution-l10d.test.ts` | R-01 — rectangle décalé de l'axe, +360° (EX-RV-01, 02) > toutes les parois sont posées, quels que soient le décalage et la résolution (ordonnées au bruit flottant près) | Réussi | Échec reproduit |
| `packages/geodata-model/src/colorgram/colorgram-proprietes.test.ts` | Colorgram — propriétés > invariants tenus sur 12 séquences aléatoires de 80 opérations, et rejeu déterministe | Réussi | Aucun échec signalé |

Le rejeu ciblé compte 6/6 réussites. La suite de comparaison reproduit 4 des six échecs de la branche. 2 cas de la branche restent sans reproduction sur cette base. La suite de la base totalise 7 737 réussites, 9 échecs et 4 cas ignorés. La vérification de licence liée au build figure dans ces cas sur le témoin sans build. La reconnexion a interrompu Web après les paquets purs. Le relevé inclut son rejeu séparé.

Le délai du loft Planche et celui de Colorgram avaient été reproduits dans la suite de la tranche 1 sur `main@b1c09375`. Les deux fichiers de test sont identiques entre cette référence et la base intégrée. [Rejeu historique](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7876742103)

## B4 / CE-04 · B4-c · Clôture du cycle global (20.12.2026)

Base : `main@465f026c`. Constat préalable : Atelier (`moteur-exact.ts`, `exact.worker.ts`) et Studio (`client-exact.ts`, `noyau-exact.worker.ts`) passent déjà par `lib/calcul/occt-client` et `lib/calcul/occt-worker`, et le Manifold partagé est fusionné (#770). Il n'y a donc pas de troisième tranche de code. Seul restait ouvert le cycle global : les échecs de délai relevés sur les tranches 1 et 2, et DB-3. Ce lot ne change aucun code.

Machine : serveur 8 cœurs et 23 Go, Node 22.24.0, sous `nice`, avec `NODE_OPTIONS=--max-old-space-size=4096`, un seul processus lourd à la fois, à côté des runners CI.

| Contrôle | Résultat |
| --- | --- |
| `npm run typecheck` | Vert, 3 min 16 |
| Suites pures, une à la fois | core-geometry 47, domain-model 142, atelier-model 1 512, planche-model 744 (1 ignoré), sandbox-planche-model 3 066 (1 ignoré), geodata-model 482, geometry-exact 44 : **0 échec** |
| Web (`apps/web`) | 2 419 réussis, 2 ignorés, **0 échec**, 105 s |
| API (`apps/api`) | 1 508 réussis, 2 ignorés, 0 échec ; **48 fichiers refusés** par la garde `TARGET_REQUIRED` (aucune base attestée ici) |
| `npm run build` | Vert, 180 s, 4,3 Go de mémoire au maximum |
| `controle-licence-occt.mjs apps/web/dist` | 5/5 : LGPL servie, binaire séparé, hors précache et hors bundle initial, taille identique au paquet (21 177 576 octets) |
| `licence-occt.test.ts` sur l'artefact construit | 5/5 |

Délais relevés sur les tranches 1 et 2 : aucun ne se reproduit. Durées mesurées au repos dans les suites complètes, pour un délai Vitest de 5 000 ms :

| Test | Durée |
| --- | ---: |
| `inflate.test.ts` (FlateDecode) | 2 314 ms |
| `revolution-l10d.test.ts` (Sandbox / Planche) | 1 935 / 1 710 ms |
| `courbes.test.ts` (budget d'écriture) | 1 533 ms |
| `effiler-loft-l22.test.ts` (Sandbox / Planche) | 1 518 / 1 370 ms |
| `colorgram-proprietes.test.ts` | 1 330 ms |
| `echanges-menu.test.ts` (cas 4, étape 7a) | 1 134 ms |
| `accrochage-departage.preuves-c.test.ts` | 799 ms |

La suite Sandbox, rejouée sur un seul cœur (`taskset -c 0`, 158 s), compte 3 066 réussis et aucun échec.

Ce sont des tests de calcul pur, sans délai réseau ni minuterie. Leur temps au repos reste sous la moitié du délai. Les échecs relevés sur les tranches 1 et 2 apparaissaient lorsque plusieurs suites ou une compilation tournaient en même temps sur la même machine. La cause la plus probable est donc la contention du processeur, et non une régression du Worker OCCT commun. Ce lot ne l'a pas démontrée en chargeant volontairement ce serveur, qui est partagé avec les runners CI. **Aucun délai n'est relevé et aucun test n'est modifié.** Si un de ces délais réapparaît en CI, il faudra rejouer le fichier seul sur le même runner avant de toucher au test.

**Verdict.** Côté navigateur et paquets, le cycle global de B4 est clos à `465f026c`. Reste ouvert : les suites API sur base attestée (DB-3), à constater en CI avec `--db3-actif`. Les recettes Chromium `p2-noyau-exact.mjs` et `studio-exact.mjs`, qui exigent l'application et la base, n'ont pas été rejouées ici : elles reviennent à l'intégration ou à la CI.
