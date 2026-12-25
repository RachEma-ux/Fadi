# B7a · Étape 2 · Protocole Studio P.118

Claude a visé le rejeu du protocole Studio sur l’exemple pédagogique public P.118, après la remise de B0d. La série de référence B0d fixe le point de comparaison pour le même parcours et les mêmes conditions. Le pilote B7 complet relève du lot CE-07 et dépend de B2 à B6 et de la qualification des données P.118. [Visa B0d](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872516591) · [Plan visé](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872572580) · [Visa B7a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872632463) · [Plan V1, §3, §7 et §8](../../../../analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md)

## Corpus et banc

- Utiliser uniquement l’exemple `p118-exemple-complet`, importé par un compte de recette sur une instance locale jetable. Le convertisseur Studio lit `levels` et `floorDesign` dans le modèle natif du prototype, dans le repère local du plan. La référence est protégée. L’installation sur une copie de travail revient à son propriétaire. Le corpus est autorisé pour le protocole sans redistribution. L’option D MNT reste fermée. [Fiche de mission et empreintes du corpus](../../../../analyses/missions/voie-b-lot-7a-mission.md#2-fixer-la-référence-de-loption-a) · [Import public](../../../../apps/api/src/routes/examples.ts) · [Convertisseur](../../../../packages/atelier-model/src/studio/exemples/p118.ts)
- Avant le lancement, consigner les SHA du produit bâti et du banc, les empreintes SHA-256 de `p118-exemple-complet.json` et `p118-native-model.json`, ainsi que les versions, l’appareil et ses quotas observés. Utiliser Chromium système headless, une fenêtre de 1 280 × 900 et une seule origine Web/API sur la boucle locale, sans simulation réseau. Relever le profil PostgreSQL/PostGIS neuf et dédié. Le serveur et sa base restent démarrés pendant les cinq paires. Comparer ces conditions au banc B0d et consigner tout écart avant d’interpréter les mesures. [Conditions B0d](../ce-00/B0D-MESURES-REFERENCE.md#protocole-établi-avant-les-essais)

## Série de mesure

1. Exécuter cinq paires en série. Pour chaque paire, inscrire un compte neuf, importer la référence par `POST /examples/p118-exemple-complet/import`, puis préparer deux copies propriétaires sans étude par API avant le premier passage. Transmettre uniquement les cookies de session au nouveau contexte de mesure.
2. Ouvrir la première copie dans le contexte neuf pour le passage froid. Ouvrir la seconde copie dans une autre page du même contexte pour le passage chaud. Le profil concerne l’état du navigateur à l’entrée dans Studio. La navigation peut réchauffer les caches avant le clic. L’API reste active et la conversion du corpus est mémoïsée dans son processus dès l’import de la référence.
3. Armer les observations de trafic et des Workers dédiés de la page avant la navigation, puis les observateurs d’état, de réponse et de tâches longues avant le clic « Charger l’exemple Studio P.118 ». Attribuer la réponse au `POST /projects/:id/studio/exemple` de la copie de l’essai.
4. Exiger un seul appel d’installation avec HTTP `201`, le lien de l’étude visible et l’état `complete` relu par l’API. Vérifier les six variantes dans l’ordre du rapport, avec la version et l’empreinte du convertisseur. La version et l’empreinte attendues sont celles du code mesuré : `6` et `a61a2f594db8` depuis le 25 décembre 2026 (`2` et `e84e96bcfe7e` pour B0d et les relevés du 19 décembre). Ouvrir ensuite la variante RDC et constater le premier mur visible. [Banc](../../../../apps/web/e2e/studio-mesures-p118.mjs) · [Route Studio](../../../../apps/api/src/routes/studio.ts) · [Référence B0d](../ce-00/B0D-MESURES-REFERENCE.md#résultats-de-référence)

| Observation | Fenêtre de mesure |
| --- | --- |
| Premier retour visible | Du clic à la première trame où l’occupation ou le lien peut être observé. Consigner si l’occupation a été observée. |
| Réponse d’installation complète | Du clic à `responseEnd` pour la ressource correspondante dans le navigateur, lorsque l’entrée Resource Timing est exploitable. |
| Étude disponible et affichage du RDC | Du clic au lien visible. Mesurer à part la navigation directe vers le RDC jusqu’au premier mur SVG visible. |
| Tâches longues | Nombre et durée totale des tâches du document qui chevauchent l’installation, du clic au lien visible. |
| Réseau, cache et Workers | Compteurs de la page de la navigation au relevé après apparition du lien. Distinguer les requêtes observées et terminées, les octets encodés des requêtes terminées, les réponses identifiées comme issues du cache, celles via le service worker et le maximum simultané de Workers dédiés observables. Cache et service worker peuvent se recouvrir. |
| Tas JS | Deux relevés, avant le clic puis après le lien. |

Après démarrage de l’instance jetable et de ses dépendances, lancer le banc depuis le SHA figé. `API_LOG` désigne le journal privé du transport de courriel local, qui permet l’activation du compte. Écrire le rapport expurgé hors dépôt avant de vérifier son contenu.

```sh
serie_sha=$(git rev-parse HEAD)
env -u MAILPIT_URL BASE_URL=http://127.0.0.1:3001 \
  CHROMIUM_PATH=/usr/bin/chromium B0D_SHA="$serie_sha" \
  API_LOG=/chemin/prive/recette-mail.jsonl OUT=/chemin/hors-depot/b7a-p118.json \
  node apps/web/e2e/studio-mesures-p118.mjs
```

## Recette de comportement

Rejouer [`studio-exemple-p118.mjs`](../../../../apps/web/e2e/studio-exemple-p118.mjs) sur la cible jetable. Vérifier l’écriture refusée sur la référence (`403 reference-protegee`), le droit `canWrite` et l’outil Ligne disponible sur la copie, les révisions d’installation, la correspondance des murs et des ouvertures du RDC avec le rapport de conversion et le retour `200 created:false` sur une étude déjà complète, sans nouvelle étude. La recette couvre aussi l’archive et la restauration de la copie. L’exécution d’une commande d’édition dans la copie reste non évaluée.

Rejouer [`studio-exemple.test.ts`](../../../../apps/api/src/lib/studio-exemple.test.ts) pour vérifier sur base simulée la reprise d’une installation partielle jusqu’à l’état complet sans doublon et le refus d’une reprise si la version change. Vérifier les familles converties et la déclaration des absences avec [`p118.test.ts`](../../../../packages/atelier-model/src/studio/exemples/p118.test.ts). Les contrôles de comportement, la reprise et les essais avec interruption ou délai injecté restent hors des statistiques froid/chaud. Les suites DB-3 passent en CI.

## Relevé et limites

- Joindre le SHA du produit et celui du banc, la commande, l’heure, les versions et l’empreinte des traces. Une paire incomplète est consignée avec son motif et exclue des statistiques de durée conformes. Présenter, pour chaque profil et chaque mesure, l’effectif, la médiane et l’étendue des valeurs disponibles. L’absence de mesure est « non évaluée ».
- Limiter les traces aux compteurs, durées et empreintes avec les métadonnées techniques du banc. Les corps HTTP, coordonnées, annexes, captures et identifiants de compte, de projet ou de session restent hors de la remise.
- La série de cinq paires mesure le parcours sur le profil testé. La fluidité d’un geste pendant l’installation, le p95 et les gains restent « non évalués » en l’absence de preuve dédiée. Les deux relevés du tas JS laissent le pic et la rétention « non évalués », tout comme les Workers hors cible, la mémoire système, serveur et GPU, les caches serveur/PostgreSQL et le temps de traitement serveur isolé. Le pilote B7 complet exige une comparaison sur une version et des conditions comparables, avec des preuves dédiées de réactivité et de gains. [Limites B0d](../ce-00/B0D-MESURES-REFERENCE.md#périmètre-et-traces) · [Contrat Compute](../../../continuity/decisions/ADR-COMPUTE-01.md)


## Relevé du 19 décembre 2026

La série de l’étape 2 a commencé à **18 h 55 min 39 s UTC** et s’est terminée à **19 h 01 min 03 s UTC**. Le protocole, le script et le dépôt étaient figés à `8e51fabb246d26d98a08bd4a7931387c7fb2dfb3` au lancement. Le fichier du script est identique à celui du banc B0d `21e5496f` (SHA-256 `4d7d0cb116476e50d962e3f40662f2ed9f35a4b8d0ff10e07720d0155d509896`). Les builds Web et API de cette série proviennent de la branche à `07df212967fbdebce4a28c41e37658fd7f41fbd8`. Leur code produit est celui de `main@77c9e5a9a13d87a359eedcf8555fc2729e7969b1`. Les deux empreintes SHA-256 du corpus correspondent à la fiche de mission.

Le rejeu utilise le même profil Cloud Debian 13 x86_64, Intel Xeon Platinum 8370C exposé à la VM, quota 4 CPU et limite 16 Gio. Node `24.22.3`, Playwright `1.56.0`, Chromium système `156.0.8078.79` headless, 1 280 × 900. L’API et le Web partagent une origine HTTP sur boucle locale, sans émulation réseau. Un nouveau profil jetable emploie PostgreSQL `16.4`, PostGIS `3.4.3` et l’image `sha256:44126d872ac91993766c341e369c539e8196614321765d36a6f1bab0419a5fa5`. Le rôle applicatif est non superutilisateur. Le build et le typecheck avaient fini, puis les suites de tests locales avaient quitté avant le début des mesures. La base et l’API sont restées démarrées pendant les cinq paires.

### Cinq paires froid et chaud

**5 paires valides sur 5.** Dans les dix passages, le navigateur a émis une requête d’installation unique et reçu `201`. La relecture de l’API a confirmé l’état `complete`, une seule étude et les six variantes ordonnées et liées au rapport. Les dix rapports ont la version `2` et l’empreinte `e84e96bcfe7e`, identiques à B0d. Les dix passages ont exposé `aria-busy`, le lien de l’étude et un premier mur SVG au RDC, sans erreur de page observée.

Les cellules présentent une médiane [minimum–maximum], avec cinq observations pour chaque profil.

| Mesure | Froid | Chaud |
| --- | ---: | ---: |
| Clic → premier retour visible, ms | 21,1 [19,4–32,4] | 21,0 [14,9–24,6] |
| Clic → fin de la réponse d’installation dans le navigateur, ms | 6 630,9 [5 709,1–8 049,8] | 3 833,0 [2 703,3–5 776,9] |
| Clic → lien de l’étude visible, ms | 6 888,9 [5 995,7–8 458,7] | 4 361,7 [3 082,2–6 002,6] |
| Navigation RDC → premier mur SVG visible, ms | 5 473,6 [4 778,3–6 754,1] | 4 674,9 [3 887,4–6 369,1] |
| Tâches longues chevauchant l’installation, nombre | 2 [1–3] | 2 [1–3] |
| Tâches longues chevauchant l’installation, durée totale en ms | 290 [215–558] | 447 [265–588] |
| Requêtes observées au relevé après le lien | 17 [17–19] | 17 [17–17] |
| Requêtes terminées au relevé après le lien | 17 [16–19] | 17 [16–17] |
| Octets encodés des requêtes alors terminées | 5 043 253 [4 880 272–5 044 418] | 681 980 [680 814–681 983] |
| Réponses identifiées comme issues d’un cache navigateur par CDP | 0 [0–0] | 0 [0–7] |
| Réponses via le service worker | 0 [0–2] | 9 [9–9] |
| Maximum simultané de Workers dédiés observables côté page | 0 [0–0] | 0 [0–0] |
| Tas JS utilisé avant le clic, octets | 18 137 508 [14 374 932–25 912 572] | 34 118 660 [25 308 308–40 984 876] |
| Tas JS utilisé après le lien, octets | 29 573 912 [10 939 908–33 327 804] | 41 389 408 [35 704 932–41 530 332] |

Un service worker contrôlait déjà la page au relevé de deux passages froids sur cinq, contre un dans B0d, et des cinq passages chauds dans les deux séries. Le nombre de requêtes et le volume d’octets observés sont proches de B0d. Les durées diffèrent sensiblement. Le lien de l’étude est passé de 1 981,2 à 6 888,9 ms en médiane à froid et de 1 879,9 à 4 361,7 ms à chaud. Le protocole et le code produit sont identiques. Les séries utilisent deux builds et deux démarrages du profil jetable. La charge de l’hôte et les temps isolés de l’API, de la base et du navigateur sont non évalués. Les mesures ne permettent pas d’attribuer la variation. La fluidité pendant l’installation, le p95 et les gains produit restent non évalués. [Série B0d de référence](../ce-00/B0D-MESURES-REFERENCE.md#résultats-de-référence)

La [trace expurgée de l’étape 2](b7a-p118-etape-2-reference.json) contient les paramètres du protocole, les compteurs, les temps, les versions et les empreintes. SHA-256 `2d01cb3d157cd492751479c9b5e34333a05f8013b17fb2a68d192df26055ee0b`.


### Vérifications séparées

- Recette `studio-exemple-p118.mjs` hors série de mesure. Les 53 contrôles ont réussi lors de la confirmation terminée à 19 h 05 min 16 s UTC, avec code Node `0`. La première invocation avait écrit 53 succès, son marqueur de fin et aucun échec, avec un retour de session `1`. La confirmation a vérifié le code du processus explicitement.
- Test ciblé du service Studio `studio-exemple.test.ts` **6 réussis sur 6**, dont la reprise d’une installation interrompue sur base simulée. Test ciblé du convertisseur `p118.test.ts` **14 réussis sur 14**. Les résultats sont séparés des durées et les suites avec base attestée DB-3 relèvent de la CI.
- Build global et typecheck verts sur le même code produit. La relance isolée de la commande CI des paquets purs et du Web rapporte **7 660 réussis, 14 échecs de durée et 3 tests déjà ignorés par le dépôt**. La garde simulée rapporte **252 réussis et 1 timeout** sur le test ARC-05 du dépôt. Les fichiers de production et les tests concernés sont hors de ce patch documentaire. Le cycle global reste ouvert.

## Référence du 25 décembre 2026, P.118 en version 6

**C’est la référence à employer pour B7c.** Elle remplace celle du 19 décembre, prise sur la conversion en version 2.

| Ce qui est mesuré | Valeur |
| --- | --- |
| Conversion P.118 | version `6`, empreinte `a61a2f594db8`, six variantes |
| `p118-exemple-complet.json` | SHA-256 `86c5b8859bf30a5a3bee0b0b1e0c21d553ea0841b4c15cb370a60138eb211cc5` |
| `p118-native-model.json` | SHA-256 `c577f1b3e182b81dee915cb6346699a6e5175c50b0899322d7bfac68a56baa83` |
| Produit et banc | commit de travail `27799b0d6`, avant report sur la branche principale |
| Heure | 25 décembre 2026, de 12 h 12 à 12 h 15, heure suisse |
| Machine | conteneur, 4 processeurs Intel Xeon à 2,30 GHz, 15 Go ; aucune carte graphique |
| Logiciels | Chromium `159.0.8154.112` sans écran, Node `22.24.0`, PostgreSQL `16.16`, PostGIS `3.4.2` |

Deux séries de cinq paires sur le même commit, chacune sur une base neuve. **Vingt passages valides sur vingt** : une seule demande
d’installation, réponse `201`, six variantes, version et empreinte attendues, aucune erreur de page.

Les cellules donnent la médiane [minimum–maximum] de cinq observations.

| Mesure | Série A, froid | Série A, chaud | Série B, froid | Série B, chaud |
| --- | ---: | ---: | ---: | ---: |
| Clic → premier retour visible, ms | 4,6 [3,6–12,3] | 7,5 [6,7–8,4] | 7,1 [5,7–11,7] | 8,0 [5,7–8,7] |
| Clic → fin de la réponse d’installation, ms | 759,2 [735,7–970,3] | 740,7 [652,6–794,4] | 672,0 [626,4–962,2] | 669,7 [582,9–692,8] |
| Clic → lien de l’étude visible, ms | 803,3 [774,3–1 030,1] | 789,9 [690,9–833,0] | 707,0 [672,2–1 019,4] | 710,3 [628,6–736,1] |
| Navigation RDC → premier mur visible, ms | 963,8 [753,0–1 024,4] | 816,2 [624,6–982,8] | 994,2 [909,7–1 006,2] | 967,0 [942,9–1 132,5] |
| Tâches longues pendant l’installation, nombre | 0 [0–0] | 0 [0–0] | 0 [0–0] | 0 [0–0] |
| Requêtes observées | 22 [22–24] | 22 [22–22] | 22 [22–24] | 22 [22–22] |
| Octets encodés des requêtes terminées | 5 499 583 [5 498 418–5 499 583] | 1 087 949 [1 086 793–1 087 958] | 5 499 583 [5 499 583–5 499 583] | 1 087 949 [1 086 793–1 087 958] |
| Workers dédiés simultanés | 0 [0–0] | 0 [0–0] | 0 [0–0] | 0 [0–0] |
| Tas JS avant le clic, octets | 26 901 728 [14 989 224–27 490 988] | 17 504 952 [17 454 532–40 337 580] | 27 296 688 [26 457 804–27 652 068] | 35 017 092 [17 723 592–35 762 564] |
| Tas JS après le lien, octets | 30 631 044 [29 673 684–35 713 160] | 43 113 488 [42 231 552–43 830 048] | 17 371 160 [12 248 960–43 238 348] | 43 307 888 [43 038 716–44 020 296] |

Lecture :

- Les étendues des deux séries se recouvrent pour toutes les durées : un écart plus petit que ces étendues ne prouve rien.
- Ces durées ne se comparent pas à celles du 19 décembre : la machine, le navigateur, le code et le modèle ont changé.
- Restent « non évalués » : une carte graphique, un téléphone, la préproduction, le p95 et la fluidité d’un geste pendant l’installation.

Traces expurgées : [série A](b7a-p118-v6-serie-a.json), SHA-256 `5c8c06dcf2c90d623a6420e0c9b946a8811ddb7960e2bb4dc06d9fff2f518fe9` ; [série B](b7a-p118-v6-serie-b.json), SHA-256 `903915b02bebfe6c9579e36f0a21e0c19d39b992308a1bf09d32d9eb796cfa2b`.
