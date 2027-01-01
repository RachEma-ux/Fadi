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
| `apps/web/src/modules/geodata/champ-image.worker.ts` | GeoData (SIG) | oui | B8.1, image d'un champ |
| `apps/web/src/modules/sandbox/planche/murs-scan.worker.ts` | Sandbox | oui | B3-b |
| `apps/web/src/modules/sandbox/planche/enveloppe-planche.worker.ts` | Sandbox | oui | B3-b |
| `apps/web/src/modules/sandbox/planche/scene-presentation.worker.ts` | Sandbox | oui | scène de présentation et compression meshopt (CPT-027) |
| `apps/web/src/modules/sandbox/planche/ensoleillement.worker.ts` | Sandbox | non | soleil, B9 |
| `apps/web/src/modules/sandbox/planche/extension-planche.worker.ts` | Sandbox | non | extensions |
| `apps/web/src/modules/sandbox/planche/scripts-planche.worker.ts` | Sandbox | non | scripts, isolement propre |
| `apps/web/src/modules/sandbox/planche/import-planche.worker.ts` | Sandbox (BIM) | oui (B8.3) | imports IFC et formats étrangers |
| `apps/web/src/modules/sandbox/planche/impression-3d.worker.ts` | Sandbox | non | impression 3D |
| `apps/web/src/modules/sandbox/planche/lire-laz.worker.ts` | Sandbox | non | nuages LAZ |
| `apps/web/src/modules/studio/exact/noyau-exact.worker.ts` | Studio (BIM) | non | OCCT (B4, OCCT-1/2) |
| `apps/web/src/modules/atelier/nouveau/exact/exact.worker.ts` | Atelier (BIM) | non | OCCT (B4, OCCT-1/2) |
| `apps/web/src/modules/atelier/nouveau/documents/generation.worker.ts` | Atelier (publication) | oui | génération de documents, B8.2c |
| `apps/web/src/modules/sandbox/planche/lumiere-scene.worker.ts` | Sandbox | oui | lumière des pièces (X-357) |

Constat au relevé : les modules GeoData, Parcours, Documents, Analyses et Collaboration n'avaient aucun Worker. B8.1
a ajouté le premier Worker de GeoData.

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
| BIM | Lecture STEP côté serveur | processus séparé (`executerAPart`), `apps/api/src/lib/sandbox-step.worker.ts` | inchangé (serveur) ; le bornage est à qualifier | — |
| BIM | Noyaux exacts OCCT | Workers propres Studio et Atelier | déjà prévu par OCCT-1/2 (option B) | OCCT-1/2 |
| Visites | Graphe de visite (`construireGrapheVisite`) recalculé avec le modèle | fil principal, `apps/web/src/modules/sandbox/planche/visite-immersive.tsx` | Worker seulement si la mesure le justifie ; clé = révision du modèle | mesure sur P.118 |
| Publication | Émission C5 (lecture du ZIP, préparation de l'émission) dans la requête | requête HTTP, `apps/api/src/lib/planche-c3-c5-emission.ts` | file sous bail (modèle B5-b) si la mesure dépasse le délai d'une requête ; migration **0107** seulement dans ce cas | mesure à la limite d'archive |
| Publication | Actualité d'une publication Studio calculée à chaque lecture | requête HTTP, `apps/api/src/lib/studio-publications.ts` | clé de calcul (manifeste + têtes) seulement si la mesure le justifie | mesure |
| Publication | Génération de documents Atelier | Worker sur l'hôte commun (B8.2c), `apps/web/src/modules/atelier/nouveau/documents/generation.worker.ts` | protocole commun (fait) | — |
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

## 6. B8.1 — SIG (GeoData) : image d'un champ hors du fil principal

Visé par le coordinateur le 20.12.2026, sur le périmètre exact du plan. Pas de migration.

- **Fait** : `champ-image-traitements.ts`, avec la nature `geodata.champ-image`, la validation des entrées et des réponses
  et le transfert du tampon RGBA. `champ-image.worker.ts` est branché sur le protocole commun. `champ-image-hors-fil.ts`
  passe par l'hôte commun et respecte les règles suivantes :
  - un canal unique : une demande plus récente écarte la précédente sans arrêter le Worker ;
  - une `CleCalcul` par demande : la même clé redonne la dernière image sans recalcul, sans table de cache ;
  - l'exécution directe ne sert que sans Worker.

  Dans le volet `panneaux/Champs.tsx` :
  - les bornes se calculent une fois par couche ;
  - l'affichage précédent reste en place jusqu'à la nouvelle image ;
  - une panne est dite, et seule l'emprise est alors affichée.

  L'essai d'indépendance de GeoData admet désormais `lib/calcul` (hôte, protocole, clé).
- **Hors lot** : `colorationIndicateur` reste synchrone dans un `useMemo` de `PageGeoData.tsx`. La passer en asynchrone
  changerait le rendu de la carte.
- **Preuves** :
  - `champ-image-caracterisation.test.ts` : octets figés, vert sur main avant le lot ;
  - `champ-image-hors-fil.test.ts` : vrai module du Worker dans un faux Worker ; mêmes octets, remplacement, même clé sans
    recalcul, panne puis indisponibilité, validation ;
  - recette autonome `apps/web/e2e/geodata-champ-hors-fil.mjs` : volet réel, Worker réel dans Chromium, grille
    synthétique de 640 × 480. Elle vérifie les mêmes octets que l'image directe et l'absence d'affichage d'une demande
    remplacée. Elle tourne en CI (tranche `complements`) et entre dans `E2E_DEFAUT` par dérivation automatique.
- **Constat du banc**, sans gain revendiqué avant la méthode B7c : `scripts/bench/geodata-champ-image-bench.mts`, rapport
  [`b81-banc-geodata.json`](b81-banc-geodata.json). Node 22, 4 processeurs du conteneur de développement, médiane de 7
  passages. Mesures Node, pas de navigateur : elles donnent l'ordre de grandeur du travail, pas un gain perçu.

  | Grille | `imageGrille` (fil principal avant B8.1) | `structuredClone(pas)` (copie vers le Worker, fil principal) | `bornesValeurs` d'un pas |
  |---|---|---|---|
  | 256² | ≈ 6 ms | ≈ 2 ms | ≈ 0,5 ms |
  | 512² | ≈ 20 ms | ≈ 10 ms | ≈ 2 ms |
  | 1024² | ≈ 78 ms | ≈ 84 ms | ≈ 11 ms |
  | 2048² | ≈ 404 ms | ≈ 456 ms | ≈ 42 ms |

  **Constat à retenir** : à partir d'environ 1024², la copie de la demande (tableau JavaScript de nombres ou `null`)
  coûte sur le fil principal autant que le coloriage qu'elle déplace, voire plus. B8.1 retire donc le calcul et le
  recalcul des bornes à chaque pas, mais pas encore le coût de la copie pour les grandes grilles.
  `colorationIndicateur` prend ≈ 0,6 ms pour 1 000 codes, ≈ 7 ms pour 10 000 et ≈ 24 ms pour 50 000.
- **B8.1-c (fait, autorisé le 21.12.2026)** : l'hôte commun accepte une charge transférée (`OptionsDemande.transfert`).
  Une demande transférée n'est jamais renvoyée à un nouveau Worker : elle est rejetée « interrompu », parce que ses
  tampons ne sont plus lisibles. Côté GeoData, chaque pas est converti une fois en grille typée au premier affichage
  (`grilleTypeeDuPas` : `Float64Array` avec `NaN` pour une valeur absente, jamais zéro ; masque en `Uint8Array`).
  Chaque demande transfère une copie typée, et la grille de la couche reste lisible pour l'animation.
  `imageGrilleTypee` donne les mêmes octets qu'`imageGrille`, ce que vérifie l'essai de caractérisation. Constat du
  banc à 2048² (même rapport) :

  | Étape | Durée médiane | Fréquence |
  |---|---|---|
  | Conversion typée | ≈ 25 ms | une fois par pas |
  | Copie typée et transfert | ≈ 13 ms | à chaque demande, contre ≈ 450 ms pour `structuredClone(pas)` |
  | Coloriage `imageGrilleTypee` | du même ordre qu'`imageGrille` | dans le Worker |

## 7. B8.2c — Publication : génération des documents de l'Atelier sur le protocole commun

Visé par le coordinateur le 21.12.2026, sur la base B8.1-c (`e33154be`). Pas de migration, `Planche.tsx` non touché.

- **Fait.**
  - `documents/generation-traitements.ts` :
    - natures `atelier.documents.vue` et `atelier.documents.feuille`, appelant `genererVue` et `composerFeuille`
      inchangés ;
    - validation de la demande et de la réponse (EX-063, niveau 2 : forme des primitives, de l'empreinte, des
      avertissements, des vues et tableaux placés) ;
    - aucun transfert : la réponse n'a pas de tampon, et le modèle est copié parce que l'interface continue de le lire.
  - `generation.worker.ts` : `brancher(self, TRAITEMENTS_GENERATION)`.
  - `generation-client.ts` :
    - un hôte commun pour la page, créé à la première demande ;
    - délai `DELAI_GENERATION_MS` de 30 s : une borne de sûreté reprise de la composition de feuille de Studio, pas
      une mesure ;
    - une panne vaut « interrompu », puis « indisponible » après trois échecs ;
    - un canal pour l'aperçu de vue et un pour la composition de feuille ; la taille d'une vue à placer n'a pas de canal
      et n'écarte rien ;
    - une `CleCalcul` par demande : définition et empreinte de ses entrées, révision pour une feuille, empreinte des
      traits externes, portée `atelier.projet:<id>`. La même clé que le dernier résultat du canal ne recalcule pas.
  - `Documents.tsx` :
    - une demande écartée n'est jamais affichée ;
    - une panne est dite dans l'aperçu (`docs-erreur`, `role="alert"`) ;
    - la clé d'aperçu porte l'empreinte des traits externes (avant : leur seule présence, des traits relus ne
      régénéraient pas l'aperçu).
- **Changement de comportement voulu.** Avec Worker, il n'y a plus de repli silencieux sur le fil principal (règle de
  B3-b et B8.1, point (a) du visa). Sans Worker module (détecté au départ, B8.2c-R), les mêmes traitements s'exécutent
  directement.
- **B8.2d (fait, visé le 21.12.2026).** La comparaison avec une version (`ComparaisonVue`) passe par le même client :
  - la vue de la version est générée par le Worker des documents sur son propre canal (`atelier.documents.comparaison`),
    sans jamais écarter l'aperçu courant ;
  - une vue par version : la clé porte la définition et l'empreinte des entrées de la vue dans le modèle de la version,
    et la même clé ne recalcule pas ; une autre version remplace la demande en cours ;
  - le côté courant reprend la vue déjà générée par l'aperçu ; `svgComparaisonVues` (mise en forme de deux vues
    générées, sans projection) reste sur le fil principal ;
  - pendant le calcul, « Génération de la vue de la version… » (`role="status"`) ; une panne est dite (`docs-erreur`),
    rien n'est rejoué.
  - Preuves : essai B8.2d de `generation-hors-fil.test.ts` (canaux indépendants, même clé sans recalcul, autre version
    remplacée, vue identique au code pur) ; la recette `atelier-documents-hors-fil.mjs` compare le résultat
    (traits retirés et ajoutés) à la comparaison directe, avec une version interceptée.
- **B8.2c-R (fait, relecture du 21.12.2026).**
  - **Détection au départ** (`lib/calcul/worker-module.ts`, `workerModuleDisponible`) : un essai de construction unique,
    mémorisé pour la page, dit si le navigateur sait lancer un Worker module. L'essai lit un script vide (adresse `blob:`
    locale) et arrête aussitôt le Worker. Un navigateur qui ne lit pas l'option `type` ou qui refuse la construction
    reçoit « non ». Le client de génération fait cet essai une fois ; sur « non », toutes les demandes vont d'emblée à
    l'exécution directe, aucun Worker n'est construit. Ce n'est pas un repli après panne : sur « oui », une panne reste
    dite, jamais rejouée sur le fil principal.
  - **Valeur retenue gelée en développement** : la valeur venue du Worker et retenue par canal est gelée en profondeur
    (`Object.freeze`, `import.meta.env.DEV`) ; une modification par un appelant échoue au lieu d'altérer le résultat
    redonné à la même clé. En exécution directe, la valeur peut partager des objets avec le modèle et n'est pas gelée.
  - **Navigateurs pris en charge pour la génération hors du fil principal** (Worker module) :

    | Navigateur | Version minimale | Sinon |
    |---|---|---|
    | Chrome, Edge (Chromium) | 80 | exécution directe |
    | Safari (macOS, iOS, iPadOS) | 15 | exécution directe |
    | Firefox | 114 | exécution directe |
    | Sans Worker (essais Node, environnement restreint) | — | exécution directe |

    Ces seuils sont ceux de la prise en charge publiée des Workers modules ; la détection ne lit jamais la version du
    navigateur, elle essaie. Le dépôt ne fixe ni `browserslist` ni cible de construction Vite : la cible par défaut de
    Vite 6 (`modules`, Chrome 87, Edge 88, Firefox 78, Safari 14) charge l'application sur des navigateurs plus anciens
    que ces seuils ; entre les deux (Firefox 78 à 113, Safari 14), la génération s'exécute directement.
  - Preuves : `worker-module.test.ts` (type lu, type ignoré, construction refusée, sans Worker) ; essais B8.2c-R de
    `generation-hors-fil.test.ts` (aucun Worker construit sans Worker module, une seule détection par client, valeur
    gelée en développement et redonnée telle quelle, rien de gelé hors développement ni en exécution directe).
- **Preuves.**
  - Empreintes SHA-256 du résultat et du SVG de trois vues et d'une feuille, figées avant le lot sur le P.118 natif du
    20.12.2026 : retrouvées à l'identique le 22.12.2026, code du lot posé sur le groupe B et même jeu (4 sur 4). Le jeu
    du dépôt a changé depuis (dalles, façade) : l'essai figé n'est pas gardé, la comparaison au code pur le remplace.
  - `generation-hors-fil.test.ts` : le vrai module du Worker tourne dans un faux Worker. Il vérifie :
    - mêmes vues et même feuille que le code pur ;
    - même clé sans recalcul ;
    - une génération remplacée n'est jamais rendue ;
    - une panne vaut « interrompu », trois fois, puis « indisponible », sans repli ;
    - une réponse forgée est refusée ;
    - une demande mal formée vaut une erreur de calcul, le Worker restant sain.
  - `frontiere-calcul.test.ts` : le module Atelier n'importe ni Studio, ni Sandbox, ni GeoData ; la génération passe par
    `lib/calcul`.
  - `b8-candidats` : la ligne passe à « oui ».
  - Recette autonome `apps/web/e2e/atelier-documents-hors-fil.mjs`. Volet réel, Worker réel dans Chromium, P.118 natif.
    Elle vérifie :
    - le SVG est identique au rendu direct ;
    - la façade remplacée n'est jamais affichée ;
    - la feuille a la même empreinte ;
    - un Worker bloqué donne « interrompu », puis « indisponible », sans aperçu calculé sur le fil principal.

    Elle tourne en CI (tranche `complements`) et dans `E2E_DEFAUT`. **Elle n'a pas été jouée par l'auteur**, faute de
    Chromium sur le poste : c'est à attester par l'intégration.
- **Constat du banc**, sans gain revendiqué avant la méthode B7c :
  - script `scripts/bench/atelier-documents-bench.mts`, rapport [`b82c-banc-documents.json`](b82c-banc-documents.json) ;
  - Node 22, 4 processeurs du conteneur de développement, médiane de 7 passages, P.118 natif.

  | Calcul | Durée médiane (fil principal avant B8.2c) |
  |---|---|
  | `genererVue` plan du RDC (3 187 primitives) | ≈ 218 ms |
  | `genererVue` façade sud | ≈ 995 ms |
  | `genererVue` coupe | ≈ 912 ms |
  | `composerFeuille` A3 (plan et façade) | ≈ 1 316 ms |
  | `structuredClone` du modèle (≈ 2,5 Mo en JSON), copie vers le Worker à chaque demande | ≈ 32 ms |
  | `structuredClone` d'une vue rendue (retour) | ≈ 1 à 6 ms |
- **Constat B8.2d-n : `empreinteVue` sur le fil principal** (nit de la relecture de B8.2d), mesuré par le même banc
  (rapport régénéré sur `7bc32e91`, médiane de 7 passages, P.118 natif) :

  | Vue (objets retenus) | `empreinteVue(modele, params)` |
  |---|---|
  | plan du RDC | ≈ 13 ms |
  | façade sud (1 403 objets) | ≈ 60 à 71 ms |
  | coupe AA (1 403 objets) | ≈ 59 à 63 ms |

  - Le coût est celui du hachage des entrées (`empreinteDe` sur les objets retenus) : la sélection `objetsVue` prend
    1 à 4 ms.
  - `ComparaisonVue` calcule `empreinteVue(modeleVersion, …)` une fois par version et par paramètres (`useMemo`). Le
    modèle d'une version de P.118 a la taille du modèle courant : la façade et la coupe dépassent le budget d'une image
    (16 ms).
  - Le même calcul a lieu sur le modèle courant :
    - à chaque rendu de `VueDetail`, sans mémorisation (`const empreinte = empreinteVue(etat, p)`) ;
    - pour chaque vue de la liste du catalogue (`fraicheur(…, empreinteVue(etat, p), …)`).
    Une façade ouverte coûte donc ≈ 60 ms par rendu, avant toute génération.
  - **Proposition (non faite, à viser)** :
    1. *Comparaison* : une version est immuable, donc sa clé peut être `versionId` et sa révision avec les paramètres,
       sans hacher le modèle. L'empreinte revient avec la vue générée (`VueGeneree.empreinte`), calculée dans le Worker.
       Plus aucun hachage d'une version sur le fil principal.
    2. *Modèle courant* : mémoriser `empreinteVue(etat, p)` par `(etat, p)` dans `VueDetail` et dans la liste (même
       référence d'état, même résultat). Un rendu sans changement du modèle ne recalcule plus. Si le coût d'un
       changement reste au-delà de 16 ms, le calcul rejoint le Worker des documents (nature
       `atelier.documents.empreinte`, même hôte, même canal que l'aperçu).
- **B8.2e (fait, visé le 21.12.2026 sur la proposition B8.2d-n).**
  - **Vue d'une version** : une version est immuable, donc sa clé (`cleGenerationVersion`) est faite de la version, de
    sa révision et des paramètres de la vue, sans hacher son modèle. L'empreinte revient avec la vue générée dans le
    Worker (`VueGeneree.empreinte`).
  - **Modèle courant** : une nature `atelier.documents.empreinte` calcule dans le même Worker les empreintes de toutes
    les vues et feuilles du modèle. Elle appelle `empreinteVue` et `empreinteFeuille`, le code pur du serveur, avec
    les mêmes résultats (essai).
    - Une demande par modèle (`empreintesDocumentsHorsFil`), mémorisée par référence de modèle et partagée par la
      liste, le détail d'une vue ou d'une feuille et le placement d'une vue.
    - Un modèle plus récent écarte le calcul du précédent, qui n'est pas retenu.
    - Sans Worker module, le même calcul est fait directement, une fois par modèle.
    - La mémorisation seule ne suffisait pas : un changement coûtait encore ≈ 260 ms. La nature Worker a donc été
      ajoutée, comme prévu au visa.
  - **Affichage** :
    - pendant le calcul, la fraîcheur et l'empreinte précédentes restent affichées (`aria-busy`), et l'aperçu
      précédent reste marqué « en cours » ;
    - au premier calcul, la fraîcheur d'un document produit est « en cours d'évaluation » ;
    - après un échec, elle est « non évaluée » et l'aperçu dit la panne ;
    - jamais de fraîcheur supposée. Trois libellés nouveaux sont traduits dans `en.json`.
  - **Banc** (même rapport, section `b82e`, régénéré sur `809ff4d5`, médiane de 7 passages, P.118 natif) :

    | Fil principal | Avant | Après |
    |---|---|---|
    | Rendu du mode Documents sans changement (liste de 3 vues et d'une feuille, détail de la façade) | ≈ 261 à 298 ms | aucun calcul |
    | Changement du modèle | les mêmes ≈ 261 à 298 ms à chaque rendu | copie du modèle vers le Worker ≈ 32 à 38 ms |
    | Comparaison avec une version (façade) | ≈ 57 à 59 ms | aucun calcul |

    Dans le Worker, hors du fil principal, les empreintes de toutes les définitions prennent ≈ 209 ms par changement.
    `empreinteFeuille` seule prend ≈ 71 ms.
  - **Reste au-delà de 16 ms** : la copie du modèle vers le Worker, ≈ 32 ms par demande. Elle a lieu une fois pour les
    empreintes et une fois par génération. La réduire suppose un modèle tenu dans le Worker et mis à jour par les
    commandes. C'est un chantier à part, non engagé ici.
  - Preuves : essais B8.2e de `generation-hors-fil.test.ts` :
    - mêmes empreintes que le code pur, par le Worker et directement ;
    - une demande par modèle, partagée ;
    - un modèle plus récent écarte le précédent, qui n'est pas retenu ;
    - validation EX-063 ;
    - clé d'une version sans empreinte du modèle, empreinte rendue par le Worker, même clé sans recalcul.

    La recette `atelier-documents.mjs` attend déjà la fraîcheur par `data-fraicheur`. Elle n'a pas été jouée ici (pas
    de Chromium).

## 8. B8.3 — BIM : import de la Planche sur le protocole commun

- **Base** : B8.2e (`claude/project-thread-jhk8tw-b82c`, `60864647`), pour la détection du Worker module au départ
  (`lib/calcul/worker-module.ts`, B8.2c-R). Branche `claude/project-thread-83373l-b83`. Sans migration.
- **Numérotation** : §7 = B8.2c à B8.2e (documents, `-b82c`) ; §8 = B8.3 (import, `-b83`) ; §9 = B8.2a et B8.2b
  (émission C5, `-83373l-b82`), renumérotée pour que les branches ne portent pas deux fois le même numéro.
- **Caractérisation d'abord** : `import-caracterisation.test.ts` fait tourner le vrai module du travailleur dans une
  portée simulée. Neuf entrées synthétiques (OBJ, STL, IFC de démonstration, scène PLY, scène allégée, référence, trop
  gros, illisible) donnent chacune une empreinte sha256 de l'issue. Ces empreintes ont été relevées avant le lot et sont
  identiques après ; seule la passerelle de l'essai a changé de protocole.
- **Fait** :
  - les traitements sont dans `import-traitements.ts` (natures `planche.import.etalonner`, `importer`, `scene`,
    `reference`, `lire-fbx`) ; le travailleur ne fait plus que `brancher` ;
  - contrat gardé : chaque réponse porte son `genre`, une lecture impossible reste une réponse « erreur » avec son code,
    « trop-gros » est une réponse finale. Les messages intermédiaires deviennent des progressions (`lu`, puis
    `insertion`) ;
  - réponses contrôlées avant lecture (EX-063, `motifReponseImport`) : incomplète, genre inattendu, débit invalide,
    forme. Les messages traduits d'avant sont gardés. La cohérence géométrique d'une référence reste contrôlée par le
    client ;
  - client `import-hors-fil.ts` sur l'hôte commun, comme la réduction (B3) : un hôte par import, arrêté à l'issue.
    Chaque import garde donc son travailleur, rendu à la fin. « Annuler » arrête le travailleur. Une panne est dite,
    jamais rejouée sur le fil principal. Sans Worker module, détecté au départ, les mêmes traitements tournent
    directement dès la première demande ;
  - aucun délai pour un import (sa borne est en triangles, comme avant) : l'hôte reçoit le plus grand délai admis par
    `setTimeout`. La lecture d'une fiche FBX garde son délai de 20 s, rendu « trop-grand », sans compter comme panne ;
  - la représentation d'une référence (positions, source en double précision) est transférée par le protocole commun.
    Les octets du fichier ne sont pas transférés : la Planche les relit (allégement, nouvel essai), ils sont copiés
    comme avant ;
  - `Planche.tsx` n'est pas touché ; aucun texte d'interface ne change.
- **Preuves** :
  - `import-caracterisation.test.ts` (9/9, mêmes empreintes) ;
  - `import-hors-fil.test.ts` (26/26 : étalonnage puis import, annulation, panne, Worker impossible à construire,
    exécution directe sans Worker module, référence STEP sur un vrai `MessageChannel`, refus des réponses forgées) ;
  - `import-hors-fil-i18n.test.ts` (messages traduits gardés) ;
  - recettes jouées en local dans Chromium : `planche-step-precision`, `planche-import`, `planche-alleger-import`,
    `planche-reference-planche`, `planche-fabricants`, `planche-fabricant-fbx`, `planche-fabricant-step`,
    `planche-fabricants-gltf-compresse`, `planche-references`, toutes vertes ;
  - suite web complète, `check-module-deps`, essai d'indépendance de la Sandbox (qui admet `lib/calcul/worker-module`).
- **Écarts au plan, visés par le coordinateur le 21.12.2026** :
  1. un hôte par import, arrêté à l'issue, au lieu d'un hôte de page. Il n'y a donc pas de compteur « indisponible
     après trois échecs » sur la session : chaque import repart d'un travailleur neuf, et sa panne est dite ;
  2. seule la représentation de la référence est transférée. Les octets du fichier restent copiés, parce que la
     Planche les relit (allégement, nouvel essai) ;
  3. pas de délai pour un import : la borne est en triangles (débit × budget). La lecture d'une fiche FBX garde son
     délai de 20 s.
- **Relecture (21.12.2026)**, favorable : un Worker recréé par l'hôte (après une panne non comptée) est toujours neuf,
  jamais celui déjà arrêté ; un essai vérifie aussi les progressions en exécution directe.
- **B8.3d (visé le 21.12.2026, fait)** : `dernierImport`, variable de module qui servait à affiner le débit après la
  pose, est retirée. Chaque issue « fini » ou « fini-scene » rend sa propre mesure (`mesure` : triangles et durée de
  construction, au moins mille triangles), et `Planche.tsx` la passe à `noterPose(issue.mesure, msPose)`. Deux imports
  simultanés ne s'écrasent plus : témoin `import-hors-fil.test.ts`, rouge avant (débit de 10 000 au lieu de 2 000),
  vert après. Un aperçu d'allègement déjà calculé n'a pas de mesure et ne touche plus au débit (il pouvait reprendre la
  mesure d'un import antérieur). Caractérisation des neuf imports inchangée.
- **Hors lot** : la lecture STEP côté serveur (`sandbox-step.worker.ts`) tourne dans un processus séparé ; les noyaux OCCT
  suivent OCCT-1/2.

- **B8.3b et B8.3c, lecture STEP au serveur** : abandonnées le 22.12.2026. La limite de corps de 40 Mio et le code
  « trop long » sont dépassés par les lectures en processus séparés, qui s'arrêtent au délai et répondent `step_limite`.
  Conclusion gardée de B8.3c : pas de moteur OCCT tenu chaud (gain ≈ 0,25 s pour 290 Mio gardés).

## 9. B8.2a et B8.2b — Publication : émission C5

- **B8.2a, le banc** (constat) : `scripts/bench/planche-c5-emission-bench.mts`. Il mesure la partie synchrone de la
  route de partage : empreinte de l'archive, `preparerEmissionC5`, comparaison des octets, et `lireZip` en lecture. Les
  jalons sont synthétiques (rectangles et feuilles ; sorties PDF, DXF et IFC). Premier constat, sur le conteneur de
  développement : la régénération prend ≈ 0,3 s pour 0,5 Mio, et 1,19 s pour une archive de 2 Mio (400 rectangles,
  10 feuilles). La règle B8.2b (plus de 1 s à la limite de 5 Mio) est donc franchie avant la limite.

  Mesure proche de la limite (21.12.2026), rapport [`b82-banc-c5.json`](b82-banc-c5.json), médiane de 7 passages sur
  4 processeurs du conteneur :

  | Jalon synthétique | Archive | Part de la limite | Partie synchrone (avant B8.2b) |
  |---|---|---|---|
  | 400 rectangles (`ajouterRectangle`), 26 feuilles | 2,06 Mio | 41 % | ≈ 1,1 à 1,3 s |
  | 34 000 rectangles en grille (`--ecrire-grille`), 10 feuilles | 4,89 Mio | 98 % | ≈ 4,8 à 5,3 s |

  Le modèle de 34 000 rectangles est écrit directement par le banc, car la construction par `ajouterRectangle` devient
  trop lente au-delà de 400 rectangles. Près de la limite, la régénération prendrait donc environ 5 s sur la boucle de
  l'API. Par le travailleur (B8.2b), un aller-retour complet sur ce jalon prend ≈ 8 s avec le travailleur de
  développement (3 passages), bien sous le délai de 60 s. Le nombre de feuilles change peu la taille de l'archive ; le
  nombre et la forme des faces la déterminent. Ces durées restent un constat ; aucun gain n'est revendiqué avant la
  méthode B7c. Elles confirment l'option A : quelques secondes, pas plusieurs dizaines.
- **B8.2b, option A** (coordinateur, 21.12.2026), sans migration et avec le même contrat HTTP. La route de partage
  (`planche-c3-c5-emission.ts`) se déroule en trois temps :
  1. une première transaction courte contrôle les droits, la taille, l'empreinte et le jalon, puis relâche les verrous ;
  2. la régénération tourne dans un processus séparé (`planche-c5-emission.worker.ts`, lancé par `executerAPart` comme les
     lectures de fichiers), avec un délai de 60 s, une mémoire bornée et une sortie validée ;
  3. une seconde transaction reprend les verrous, relit les droits et le jalon (incarnation, jalon, contenu), compare
     les octets et écrit.

  Un jalon changé donne 409 « jalon ». Un délai ou une panne donne 503 (`emission_delai`, `emission_indisponible`). Dans
  les deux cas, rien n'est écrit.

  Relecture (21.12.2026, file refaite le 22.12.2026) :
  - **File** (22.12.2026) : le `worker_threads` propre au lot et son plafond de 2 calculs sont abandonnés. L'émission
    prend son tour dans la file des lectures (`avecPlaceDeLecture`) : un calcul à la fois, une demande par compte. Au-delà,
    refus 503 `emission_indisponible`.
  - **Connexions** : chaque transaction prend sa connexion du pool et la rend aussitôt. Aucune connexion n'est tenue
    pendant le calcul.
  - **Durée** : une requête de partage peut durer 60 s de calcul et davantage si elle attend son tour (attente du tour, délai du calcul et deux transactions). Le
    délai du proxy et celui du client doivent être au moins égaux, sinon le client voit une coupure alors que le
    serveur termine.
  - **Reprise** : elle reste idempotente. Après un 503 ou une coupure, le client renvoie la même demande. Un partage
    déjà écrit rend le même identifiant (clé projet, propriétaire, planche, incarnation, jalon, empreinte de
    l'archive), jamais une seconde émission.
- **Preuves B8.2b** :
  - `sandbox-planches.test.ts`, caractérisation des codes et des octets, inchangée et verte ;
  - `sandbox-planches-c5-hors-fil.db3.test.ts` : verrou du projet pris par une autre transaction pendant le calcul,
    aucune connexion du pool tenue pendant le calcul (rouge avant la relecture), planche recréée pendant le calcul,
    délai et panne ;
  - `planche-c5-emission-calcul.test.ts` : le vrai travailleur rend les mêmes octets, avec refus, délai, panne,
    file commune et validation de la sortie.
- **File durable (option B)** : à reprendre seulement si une mesure montre des calculs de plusieurs dizaines de
  secondes (décision du coordinateur). Elle demanderait une migration (0109 au 21.12), une réponse 202 et une maquette.

## 10. B8.4a — Visites : mesure du graphe de visite

Numérotation commune aux branches de B8 : §6 = B8.1 (GeoData), §7 = B8.2c à B8.2e (documents), §8 = B8.3 (import),
§9 = B8.2a et B8.2b (émission C5), §10 = B8.4 (visites). 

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
  `segmentPraticable`, `trajetLocal` et `obstacle`. Elle a été relevée avant B8.4 et doit rester identique.
- **B8.4b, abandonnée le 22.12.2026** : la mémoire de mesures propre à ce lot (`memoireMesuresLocaux`) faisait le même
  travail que `lectureDalles`, écrite ensuite dans `locaux.ts` par le lot « la vue ne refait que les objets changés »
  (mémoire gardée par modèle, donc aussi utile hors de la visite). Un seul mécanisme reste : le plus récent. Pour
  mémoire, B8.4b mesurait 20,8 ms au p95 à 148 locaux, au lieu de 130,4 ms. Tant que l'autre lot n'est pas fusionné,
  ce gain n'est **pas** livré ; après sa fusion, rejouer le banc avant de décider d'un Worker (B8.4c).
- **Banc rejoué le 1er janvier 2027**, `lectureDalles` étant dans main (CPT-184). Même machine, même script, `f6601cbc` puis
  la tête du jour ([`b84-banc-visite-2027-01-01.json`](b84-banc-visite-2027-01-01.json)) ; 21 passages chacun, p95 :

  | Locaux | Avant (`f6601cbc`) | Aujourd'hui | Seuil de 50 ms |
  |---|---|---|---|
  | 4 | 0,94 ms | 3,58 ms | non franchi |
  | 38 | 10,17 ms | 23,67 ms | non franchi |
  | 148 | 112,21 ms | **90,43 ms** | franchi |
  | 326 | 918,47 ms | **205,93 ms** | franchi |

  Le gain est net sur le plus grand modèle (4,5 fois), faible à 148 locaux, et les petits modèles coûtent plus qu'avant tout
  en restant sous le seuil. Les 20,8 ms que mesurait B8.4b à 148 locaux ne sont donc **pas** atteintes. Entre les deux versions,
  le calcul a aussi changé : l'écart ne mesure pas `lectureDalles` seule. Un passage précédent, machine plus chargée, donnait
  120,9 et 296,0 ms. Le seuil restant franchi à 148 locaux, B8.4c est à décider ; rien n'est engagé.
- **Pour un éventuel B8.4c** : le graphe porte des fonctions (`contient`, `segmentPraticable`,
  `trajetLocal`, `obstacle`) qui ne passent pas par `postMessage`. Le Worker rendrait donc les données (locaux,
  liaisons, indisponibilités, appuis, faces avec leurs bornes), et le fil principal reconstruirait les fonctions sans
  rien recalculer.

## 11. B8.2f — Publication : actualité des publications Studio (mesure)

Visa du coordinateur le 21.12.2026 : la mesure d'abord ; une clé de calcul (manifeste + têtes, invalidée par la révision, jamais par
une durée) seulement après visa sur les chiffres.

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
