# CE-08, Voie B — B8.0 : cadrage de l'extension progressive du Compute

Relevé sur `main@09e62dce` (20.12.2026). Lot de cadrage, **sans code produit ni migration**. Il prépare B8 (« SIG, BIM,
visites, publication, économie », taille XL), que le plan d'implémentation place après B7 et ouvre **par module, sur
autorisation**.

## 1. Objet et limites

- **Prérequis B7 non levé.** B7a (protocole et référence P.118) est sur main (#837). B7b (calcul hors fil P.118) et B7c
  (mesures après) sont attribués à la voie Codex B (plan visé, #847 7895548733). Aucun module B8 ne passe au code avant
  l'autorisation du coordinateur, et **aucun gain n'est revendiqué** avant que la mesure B7c ait fixé la méthode.
- **Rien de nouveau dans l'infrastructure** (concept 3D-ENGINE-ET-COMPUTE-ENGINE) : pas de Redis, de file, de stockage ni
  d'exécuteur de plus. Côté navigateur, les modules réutilisent `lib/calcul` (hôte de Worker, ordonnanceur, `CleCalcul`,
  registre des caches B6). Côté serveur, ils réutilisent la file PostgreSQL sous bail (exports #753, B5-b).
- **Hors périmètre** : `Planche.tsx`, les fichiers des lots ECO en cours (voie D, Studio 06), B7b et B7c.
- Contenu de la fiche : l'inventaire des Workers (§2, figé par `apps/web/src/lib/calcul/b8-candidats.test.ts`), les
  candidats par module (§3), l'ordre proposé (§4) et les critères de sortie communs (§5).

## 2. Inventaire des Workers du navigateur

Chaque fichier `*.worker.ts` de `apps/web/src` figure ici : l'essai d'inventaire échoue si un Worker apparaît sans être
classé. « Protocole commun » signifie que le Worker se branche par `brancher()` (`lib/calcul/protocole-worker.ts`).

| Worker | Module | Protocole commun | Remarque |
|---|---|---|---|
| `apps/web/src/lib/contrats-projet/tuilage-k1.worker.ts` | contrats projet | oui | K1 |
| `apps/web/src/modules/studio/workers/studio.worker.ts` | Studio | oui | traitements Studio (B2) |
| `apps/web/src/modules/sandbox/planche/reduction-maillage.worker.ts` | Sandbox | oui | pilote B3 |
| `apps/web/src/modules/sandbox/planche/murs-scan.worker.ts` | Sandbox | non (oui en B3-b) | branche B3-b, hors main |
| `apps/web/src/modules/sandbox/planche/enveloppe-planche.worker.ts` | Sandbox | non (oui en B3-b) | branche B3-b, hors main |
| `apps/web/src/modules/sandbox/planche/ensoleillement.worker.ts` | Sandbox | non | soleil, B9 |
| `apps/web/src/modules/sandbox/planche/extension-planche.worker.ts` | Sandbox | non | extensions |
| `apps/web/src/modules/sandbox/planche/scripts-planche.worker.ts` | Sandbox | non | scripts, isolement propre |
| `apps/web/src/modules/sandbox/planche/import-planche.worker.ts` | Sandbox (BIM) | non | imports IFC et formats étrangers |
| `apps/web/src/modules/sandbox/planche/impression-3d.worker.ts` | Sandbox | non | impression 3D |
| `apps/web/src/modules/sandbox/planche/lire-laz.worker.ts` | Sandbox | non | nuages LAZ |
| `apps/web/src/modules/studio/exact/noyau-exact.worker.ts` | Studio (BIM) | non | OCCT (B4, OCCT-1/2) |
| `apps/web/src/modules/atelier/nouveau/exact/exact.worker.ts` | Atelier (BIM) | non | OCCT (B4, OCCT-1/2) |
| `apps/web/src/modules/atelier/nouveau/documents/generation.worker.ts` | Atelier (publication) | non | génération de documents |

Constat : les modules GeoData, Parcours, Documents, Analyses et Collaboration n'ont aucun Worker.

## 3. Candidats par module

Les durées et les tailles restent **à mesurer** (protocole B7a/B7c) : ce tableau dit où le calcul tourne aujourd'hui, pas
qu'il est lent.

| Module | Calcul | Où il tourne | Contrat cible | Préalable |
|---|---|---|---|---|
| SIG (GeoData) | Image RGBA d'une grille de champ, pixel par pixel (`imageGrille`) | fil principal, `apps/web/src/modules/geodata/champs-ops.ts` | Worker par l'hôte commun, `CleCalcul` (grille + bornes), transfert du tampon | mesure de la grille la plus grande servie |
| SIG (GeoData) | Rendu de l'image en PNG (`toDataURL`) avant la pose sur la carte | fil principal, `apps/web/src/modules/geodata/carte/moteur-maplibre.ts` | `OffscreenCanvas` dans le même Worker, sinon inchangé | idem |
| SIG (GeoData) | Classification en quantiles d'un indicateur (`colorationIndicateur`) | fil principal, `apps/web/src/modules/geodata/composition-ops.ts` | Worker, sauf si la mesure montre un coût négligeable | mesure du nombre de codes par indicateur |
| SIG (serveur) | Dérivés du terrain (GDAL), exports, acquisitions | serveur, `apps/api/src/lib/geodata/terrain/derives.ts`, `apps/api/src/lib/geodata/acquisitions/execution.ts` | déjà en file sous bail (#753, SU-5) : rien à déplacer, qualifier seulement | — |
| BIM | Imports IFC et formats étrangers | Worker propre, `apps/web/src/modules/sandbox/planche/import-planche.worker.ts` | protocole commun (`brancher`), annulation et résultat tardif comme en B3 | caractérisation de l'import P.118 |
| BIM | Lecture STEP côté serveur | `worker_threads`, `apps/api/src/lib/sandbox-step.worker.ts` | inchangé (serveur) ; le bornage est à qualifier | — |
| BIM | Noyaux exacts OCCT | Workers propres Studio et Atelier | déjà prévu par OCCT-1/2 (option B) | OCCT-1/2 |
| Visites | Graphe de visite (`construireGrapheVisite`) recalculé avec le modèle | fil principal, `apps/web/src/modules/sandbox/planche/visite-immersive.tsx` | Worker seulement si la mesure le justifie ; clé = révision du modèle | mesure sur P.118 |
| Publication | Émission C5 (lecture du ZIP, préparation de l'émission) dans la requête | requête HTTP, `apps/api/src/lib/planche-c3-c5-emission.ts` | file sous bail (modèle B5-b) si la mesure dépasse le délai d'une requête ; migration **0107** seulement dans ce cas | mesure à la limite d'archive |
| Publication | Actualité d'une publication Studio calculée à chaque lecture | requête HTTP, `apps/api/src/lib/studio-publications.ts` | clé de calcul (manifeste + têtes) seulement si la mesure le justifie | mesure |
| Publication | Génération de documents Atelier | Worker propre, `apps/web/src/modules/atelier/nouveau/documents/generation.worker.ts` | protocole commun | — |
| Économie | Studio 06 (lots ECO) | branche de la voie D, hors main | à cadrer après fusion des lots ECO | fusion ECO-L03 à L09 |

## 4. Ordre proposé

1. **B8.1 SIG (GeoData)**, côté navigateur : champ et classification. Pas de migration. Le module n'a encore aucun
   Worker, et ces calculs sont purs et déjà isolés du DOM. Accord de principe du coordinateur, à confirmer.
2. **B8.2 Publication** : l'émission C5 sous bail, si la mesure le justifie (0107), puis la génération de documents sur le
   protocole commun.
3. **B8.3 BIM** : l'import Planche sur le protocole commun. OCCT suit son propre lot.
4. **B8.4 Visites**, après mesure.
5. **B8.5 Économie**, après la fusion des lots ECO.

Chaque sous-lot attend l'autorisation du coordinateur et la méthode de mesure B7c.

## 5. Critères de sortie communs à chaque sous-lot

- Caractérisation identique avant et après (même résultat, octet pour octet quand le résultat est binaire).
- Annulation, délai, résultat tardif rejeté, panne du Worker (`interrompu`, puis `indisponible` après trois échecs) : comme
  en B3 et B3-b.
- Une `CleCalcul` par demande. Aucun recalcul sur un changement de couleur ou de caméra.
- Recette dans la CI et dans `E2E_DEFAUT`.
- Gain publié seulement s'il dépasse la variabilité mesurée en B7a.
- Checkpoint `docs/workstreams/moteur-3d` (HANDOFF, STATUS, TASKS).

## 10. B8.4a — Visites : mesure du graphe de visite

Numérotation commune aux branches de B8 : §6 = B8.1 (GeoData), §7 = B8.2c à B8.2e (documents), §8 = B8.3 (import),
§9 = B8.2a et B8.2b (émission C5), §10 = B8.4 (visites). Cette branche part de B8.0 et ne porte que §10.

- **Calcul mesuré** : `construireGrapheVisite` (paquet `sandbox-planche-model`) est recalculé sur le fil principal par
  un `useMemo` de `visite-immersive.tsx`, à chaque changement du modèle ou de l'état des travaux. `niveauxTries` est
  négligeable (moins de 0,01 ms).
- **Banc** : `scripts/bench/planche-visite-bench.mts` (npx tsx), rapport [`b84-banc-visite.json`](b84-banc-visite.json).
  Médiane et p95 sur 21 passages, Node 22, 4 processeurs du conteneur de développement.
- **Modèles** : synthétiques, propres au banc. Il y a n niveaux de 3 m ; chaque niveau a r rangées de c locaux de
  4 × 4 m, séparés par des murs de 0,2 m rattachés à leur niveau et percés d'une porte ; un escalier attesté relie chaque
  niveau au suivant. **Le dépôt ne contient aucune Planche de P.118** : P.118 n'est donc pas mesuré, et aucun modèle
  n'a été inventé pour le représenter.

  | Niveaux × rangées × colonnes | Locaux | Liaisons | Médiane | p95 | p95, état des travaux filtré | Seuil de 50 ms franchi |
  |---|---|---|---|---|---|---|
  | 1 × 1 × 4 | 4 | 3 | 0.41 ms | **0.61 ms** | 0.43 ms | non |
  | 2 × 3 × 6 | 38 | 31 | 5.61 ms | **6.67 ms** | 5.46 ms | non |
  | 3 × 6 × 8 | 148 | 128 | 121.49 ms | **130.44 ms** | 130.15 ms | oui |
  | 4 × 8 × 10 | 326 | 291 | 789.56 ms | **886.78 ms** | 880.3 ms | oui |

- **Constat** : la croissance est bien plus que linéaire. Le seuil visé (p95 ≥ 50 ms, règle du volume composé F04)
  est franchi entre 38 et 148 locaux. Un bâtiment de trois niveaux à une cinquantaine de locaux par niveau est
  plausible pour la Planche ; le recalcul y coûterait alors plusieurs images à chaque modification, pendant la visite.
- **Profil** (3 × 6 × 8, 5 passages) : environ la moitié du temps propre se passe dans `boiteOccurrence`
  (`geometrie-libre.ts`), appelée par les contrôles des murs et des baies. Une correction de l'algorithme (boîtes
  mémorisées par occurrence pendant un même calcul) pourrait suffire, sans Worker. C'est à mesurer avant de choisir.
- **Constat (anomalie visible), corrigé par B8.4d** : une porte d'un mur sans niveau, entre deux niveaux superposés,
  avait deux locaux candidats, un par niveau, et la visite la refusait (« raccord-indisponible »). Rectification du
  21.12.2026 : `executerMur` passe par `poserHistorique`, qui rattache déjà chaque nouvel objet au niveau de travail
  (`rattacherNouveauxObjets`) ; le défaut ne touchait que les murs posés sans niveau de travail (« Tous les étages ») et
  les murs anciens. Rattacher ces murs serait inventer un niveau.
- **B8.4d (visée le 21.12.2026, faite)** : pour un mur sans niveau, `construireGrapheVisite` garde, de chaque côté, le
  seul local superposé dont la baie encadre le sol fini (pied au plus au sol, dégagement positif), la règle déjà
  appliquée au raccord. Aucun mur n'est modifié, aucune migration. S'il reste zéro ou plusieurs candidats, la porte
  n'est pas raccordée : motif « raccord-ambigu » (« Passage non évalué… »), jamais de choix par défaut. Trois témoins
  dans `graphe-visite-caracterisation.test.ts` : mur sans niveau raccordé, cas ambigu, mur posé au niveau de travail.
  L'empreinte de caractérisation est inchangée.
- **Caractérisation** : `packages/sandbox-planche-model/src/graphe-visite-caracterisation.test.ts` porte sur deux
  niveaux, 14 locaux, 8 portes et un escalier. L'empreinte sha256 couvre les données et les réponses de `contient`,
  `segmentPraticable`, `trajetLocal` et `obstacle`. Elle a été relevée avant B8.4b et doit rester identique.
- **B8.4b, correction de l'algorithme (visée le 21.12.2026, faite)** : `mesurerLocal` prend une mémoire facultative
  (`memoireMesuresLocaux`), créée par `construireGrapheVisite` pour un seul calcul. Elle garde les boîtes des
  occurrences et la scène, au lieu de les recalculer pour chaque local dans `epaisseurDalle`. Sans mémoire, le calcul
  est inchangé (autres appelants). Rapport [`b84b-banc-visite.json`](b84b-banc-visite.json) :

  | Locaux | p95 avant | p95 après | p95 après, travaux filtrés | Même graphe (empreinte) |
  |---|---|---|---|---|
  | 4 | 0.61 ms | **0.83 ms** | 0.48 ms | oui |
  | 38 | 6.67 ms | **4.64 ms** | 5.36 ms | oui |
  | 148 | 130.44 ms | **20.77 ms** | 18.81 ms | oui |
  | 326 | 886.78 ms | **68.06 ms** | 66.17 ms | oui |

  À 148 locaux, le p95 passe sous le seuil (≈ 21 ms) : **pas de Worker**, comme le prévoyait le visa. À 326 locaux,
  il reste ≈ 68 ms ; si un projet réel atteint cette taille, B8.4c (Worker, données seules, fonctions reconstruites sur
  le fil principal) se décidera sur sa mesure. La caractérisation est inchangée.
- **Pour un éventuel B8.4c** : le graphe porte des fonctions (`contient`, `segmentPraticable`,
  `trajetLocal`, `obstacle`) qui ne passent pas par `postMessage`. Le Worker rendrait donc les données (locaux,
  liaisons, indisponibilités, appuis, faces avec leurs bornes), et le fil principal reconstruirait les fonctions sans
  rien recalculer. 

## 11. B8.2f — Publication : actualité des publications Studio (mesure)

Numérotation commune aux branches de B8 : §6 = B8.1, §7 = B8.2c à B8.2e, §8 = B8.3, §9 = B8.2a et B8.2b, §10 = B8.4,
§11 = B8.2f. Cette branche est empilée sur B8.4 (§10), pour une seule PR « constats Compute ». Visa du coordinateur le 21.12.2026 : la mesure d'abord ;
une clé de calcul (manifeste + têtes, invalidée par la révision, jamais par une durée) seulement après visa sur les
chiffres.

- **Ce qui est calculé** : à chaque lecture, `views()` (`apps/api/src/lib/studio-publications.ts`) compare le manifeste
  figé de chaque dossier aux têtes des variantes et aux noms courants. La liste lit seulement le cache des documents
  régénérés (`regenerationCache`) ; la lecture d'un dossier régénère SVG, DXF, IFC et feuille PDF (contrôle exact).
- **Banc** [`scripts/bench/studio-publications-actualite.banc.ts`](../../../../scripts/bench/studio-publications-actualite.banc.ts)
  (routeur Express réel, base simulée de Studio, hors de `npm test`, configuration `vitest-banc-api.config.mts`) :
  une variante de 50 ou 500 boîtes, des dossiers alternés « complet » et « dessin 2D », 21 lectures par point. Rapport
  [`b82f-banc-publications.json`](b82f-banc-publications.json). La base simulée ne mesure aucune entrée-sortie
  PostgreSQL, mais elle ajoute ses propres copies de lignes.

| Dossiers | Objets | Liste, p95 | Lecture d'un dossier complet, p95 |
|---:|---:|---:|---:|
| 10 | 50 | 3,0 ms | 5,6 ms |
| 100 | 50 | 9,1 ms | 6,4 ms |
| 500 | 50 | 39,8 ms | 10,5 ms |
| 10 | 500 | 2,3 ms | 28,0 ms |
| 100 | 500 | 11,6 ms | 27,2 ms |
| 500 | 500 | 57,1 ms | 35,8 ms |

- **Lecture** : la lecture exacte, la plus coûteuse par dossier, reste sous 36 ms à 500 boîtes. La liste croît avec le
  nombre de dossiers de l'étude et ne passe le seuil de 50 ms qu'à 500 dossiers d'une variante de 500 objets. Elle ne
  régénère rien : son coût est celui des vues ligne par ligne (validation et JSON canonique des manifestes), et une clé
  « manifeste + têtes » n'économiserait que la comparaison, pas la relecture des lignes.
- **Décision (coordinateur, 21.12.2026)** : constat seul, sans cache ni clé de calcul.
- **Suivi** : paginer la liste des publications d'une étude dès qu'une étude réelle atteint quelques centaines de
  dossiers ; ce n'est pas une clé de calcul.

## 12. B8.3b — BIM : bornage de la lecture STEP côté serveur (qualification)

Branche empilée sur la branche « constats » (§10, §11). Visa du coordinateur le 21.12.2026 : la mesure d'abord, un
correctif seulement après visa sur les chiffres, aucun essai lourd sur un serveur où tourne un job de CI (tout a été
joué dans un conteneur de développement, 4 cœurs, 15 Gio).

- **Bornes actuelles** : corps de requête au plus 60 Mio (`LIMITE_FICHIER_REFERENCE`) ; une lecture par processus
  (`lectureStepEnCours`, sinon 429 `step_occupe` avec `Retry-After: 1`) ; un travailleur `worker_threads` neuf par
  lecture, qui charge OCCT à chaque fois ; délai de 15 s, puis arrêt du travailleur et 413 `step_limite` ; scène rendue
  au plus 16 Mio ; annulation à la fermeture de la requête (503 `step_indisponible`). Le travailleur n'a pas de
  `resourceLimits`, qui ne borneraient de toute façon pas la mémoire du WASM.
- **Banc** [`scripts/bench/sandbox-step-bench.mts`](../../../../scripts/bench/sandbox-step-bench.mts) (prismes à 64
  côtés écrits par OCCT, aucune donnée de projet), rapport [`b83b-banc-step.json`](b83b-banc-step.json) :

| Pièces | Fichier | Lecture (médiane, max) | Pic de mémoire ajouté | Résultat |
|---:|---:|---:|---:|---|
| 10 | 2,5 Mio | 1,6 s (2,2 s) | +388 Mio | scène de 0,16 Mio |
| 50 | 12,8 Mio | 3,6 s (3,6 s) | +218 Mio | scène de 0,79 Mio |
| 100 | 25,8 Mio | 6,9 s (6,9 s) | +344 Mio | scène de 1,53 Mio |
| 150 | 38,9 Mio | 9,9 s (10,0 s) | +479 Mio | scène de 2,25 Mio |
| 230 | 60,1 Mio | 15,1 s (15,1 s) | +692 Mio | 422 `step_trop_long` (délai) |

  Deux lectures par taille ; la médiane de deux mesures est la moyenne des deux (relecture P2, 21.12.2026). Le rapport
  a été relevé après les correctifs : la ligne de 60 Mio rend `step_trop_long`, avant les correctifs elle rendait
  `step_limite`. Une telle lecture n'arrive plus par la route, qui refuse désormais le corps au-delà de 40 Mio.
- **Constats** :
  1. Un fichier à la limite du corps (60 Mio) n'est jamais lu : il atteint le délai de 15 s. Sur cette machine, la
     limite pratique est vers 50 Mio. Le refus est alors le même code que le dépassement de taille (`step_limite`).
  2. Le délai fonctionne : le travailleur est arrêté à 15 s et sa mémoire est rendue (relevé une seconde après).
  3. Le chargement d'OCCT coûte environ 1,5 à 2 s à chaque lecture, puisque chaque lecture a son travailleur neuf.
  4. Le pic de mémoire reste sous 0,7 Gio par lecture, et une seule lecture a lieu à la fois par processus.
- **Témoins ajoutés** : `sandbox-step.test.ts` (une unité inconnue donne `step_unite` par le travailleur) ;
  `sandbox-references.test.ts`, suite DB-3 (la première lecture est tenue par un crochet de témoin après la prise du verrou ; une seconde lecture reçoit alors 429 `step_occupe` avec
  `Retry-After: 1`, puis la suivante passe). Les refus `step_fichier` (en-tête, fichier tronqué) et l'annulation étaient
  déjà couverts ; les refus du lecteur lui-même le sont dans `packages/geometry-exact/src/step-scene.test.ts`.
- **Propositions, à viser** : (a) borner le corps STEP à ce qui se lit dans le délai (par exemple 40 Mio), ou porter le
  délai à la limite actuelle, avec la mesure de la préproduction ; (b) un code distinct pour le délai dépassé, pour que
  le message dise « trop long à lire » et non « trop volumineux ». Le témoin du délai demanderait un délai réglable (un
  essai à 15 s réels serait trop lourd pour la CI).
- **Correctifs visés (coordinateur, 21.12.2026), faits** :
  - (b) le délai dépassé rend `step_trop_long` (422) et non plus `step_limite` : message « La lecture du STEP a dépassé
    le délai. Utilisez un fichier plus léger ou découpez l’assemblage. » (FR et EN dans `messages.ts`, code connu de
    `references-client.ts`). `lireStepSandbox` accepte un délai réglable (`delaiMs`) pour son témoin seulement ; la route
    garde 15 s. Témoin : `sandbox-step.test.ts` (délai de 1 ms → `step_trop_long`).
  - (a) le corps STEP est borné à 40 Mio (`LIMITE_CORPS_STEP_OCTETS`), en prélecture (`/lire-step`) comme en archive
    d'un fichier annoncé STEP, avec 413 `step_limite` et rien d'écrit. **Cette borne vient du banc cloud (≈ 9,8 s pour
    38,9 Mio) ; elle est à revérifier en préproduction.** Les autres formats gardent la limite commune de 60 Mio.
    Témoin : `sandbox-references.test.ts` (40 Mio + 1 refusé dans les deux routes), 9/9 sur base DB-3 locale.

## 13. B8.3c — BIM : travailleur OCCT serveur gardé chaud (banc seulement)

Visa du coordinateur le 21.12.2026 : le banc seul ; le recyclage n'est visé qu'après les chiffres.

- **Banc** [`scripts/bench/sandbox-step-chaud-bench.mts`](../../../../scripts/bench/sandbox-step-chaud-bench.mts) : la même
  suite de lectures (10, 10, 150, 10, 10 prismes) d'abord telle quelle (un travailleur neuf par lecture,
  `lireStepSandbox`), puis par un travailleur qui charge OCCT une seule fois
  ([`sandbox-step-chaud.worker.mts`](../../../../scripts/bench/sandbox-step-chaud.worker.mts)). Rapport
  [`b83c-banc-step-chaud.json`](b83c-banc-step-chaud.json), conteneur cloud de 4 cœurs.

| Lecture | Telle quelle | Travailleur chaud | Mémoire gardée par le travailleur chaud |
|---|---:|---:|---:|
| 2,5 Mio (×2) | 0,85 s | 0,59 à 0,60 s | ≈ 80 Mio |
| 38,9 Mio | 9,8 s | 10,7 s | ≈ 445 Mio |
| 2,5 Mio (×2), après la grosse lecture | 0,84 s | 0,59 s | ≈ 290 Mio, jamais rendus |

- **Lecture** : garder OCCT chaud n'économise qu'environ 0,25 s par lecture (le chargement d'OCCT dans un travailleur
  neuf est plus court que l'estimation de 1,5 à 2 s du plan : celle-ci comptait le premier chargement du processus).
  Sur une grosse lecture, le travailleur chaud n'est pas plus rapide. En revanche, il garde ≈ 290 Mio de mémoire WASM
  après une grosse lecture, alors que le travailleur neuf rend tout à son arrêt.
- **Proposition** : ne pas garder de travailleur chaud ; le modèle actuel (un travailleur par lecture, une lecture par
  processus) reste le bon compromis. Décision du coordinateur attendue.
