# CE-00, lot B0c : algorithmes réellement utilisés, par module

| Référence | Valeur |
|---|---|
| Plan | `analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`, §3, lot B0c |
| Révision inspectée | `main@743dbb78` (6 décembre 2026) |
| Périmètre | Les calculs exécutés par les composants C01 à C48 de l'[inventaire B0a](B0A-INVENTAIRE.md), suivis jusqu'aux fonctions du modèle qu'ils appellent ([graphe B0b](B0B-GRAPHE-DEPENDANCES.md)) |
| Méthode | Lecture du code et des en-têtes de méthode à cette révision. Un algorithme est retenu s'il est appelé par un composant (import ou Worker) ; la méthode est celle que le code déclare et applique, sans mesure de justesse ni de performance (lots B0d et B0f) |

## 1. Navigateur : Planche (Sandbox)

| Composant | Calcul | Algorithme | Fichiers |
|---|---|---|---|
| C10 réduction, C09 allègement | Réduire un maillage | Triangulation des faces planes par découpe en oreilles (trous reliés par des ponts, éventail de secours si le contour est dégénéré), puis contraction de demi-arêtes guidée par les quadriques d'erreur (Garland et Heckbert) avec condition de lien et refus des triangles retournés ; arêtes vives, bords et arêtes non manifold gardés ; écart mesuré dans les deux sens (sommets, milieux, centres) | `sandbox-planche-model/src/maillage.ts` (`triangulerFace`), `maillage-reduction.ts` (`apercuReductionContenu`) |
| C09 allègement | Part des faces gardée sous un écart admis | Recherche par dichotomie de la plus petite part qui tient sous l'écart ; un composant est réduit une fois pour toutes ses poses | `alleger-import.ts` (`allegerScene`) |
| C09 import | Lire OBJ, STL, IFC ; glTF, GLB, PLY, 3MF, DAE, 3DS ; archive ZIP | Lecteurs écrits dans le modèle, sans bibliothèque de format | `echanges-import.ts` (`FormatImport`), `formats-3d.ts` (`FormatFabricant`), `deplierSiZip` |
| C10 scan | Murs depuis un plan scanné | Seuil trait / papier par la méthode d'Otsu ; plages sombres horizontales et verticales regroupées en traits ; ligne médiane par moindres carrés et écart quadratique moyen ; appariement de traits parallèles (mur double) ou trait plein (mur poché) | `murs-scan.ts` (`detecterMursScan`) |
| C08 booléens | Union, différence, intersection de maillages | Bibliothèque `manifold-3d` (WASM) injectée comme adaptateur ; retour en faces planes par fusion des triangles coplanaires | `apps/web/src/modules/sandbox/planche/booleens-manifold.ts`, `maillage.ts` |
| C35 ensoleillement | Heures d'ensoleillement par point d'une face | Position du soleil `positionSoleil` (formules NOAA) ; silhouette des masques vue du point calculée une fois par tranches d'azimut (`silhouetteMasques`) ; test de masque par intervalles de hauteur (`estMasque`) ; somme des temps représentés par les instants où le soleil est devant la face et hors masque | `soleil-l5.ts`, `ensoleillement.ts` |
| C35 irradiation | Irradiation des faces depuis un fichier météo EPW | Direct = somme de DNI × cos(incidence) hors masque ; diffus du ciel isotrope (DHI × facteur de vue `(1 + cos β) / 2`, ou intégrale privée des directions masquées) ; aucune donnée climatique dans le code | `irradiation.ts` (`calculerIrradiation`, `lireEpw`) |
| C35 ombres | Ombre capturée, série d'une journée, ombres cumulées, ombre sur les voisins | Projection des triangles sur le plan de la face selon la direction du soleil, réunion des projections coupée au bord de la face, aire exacte par formule de Green sur le contour ; ombre sur les voisins = différence des heures ensoleillées avant et après le projet (même moteur lancé deux fois) | `ombres-capturees.ts` (`ombreSurFace`), `ombre-voisins.ts` |
| C36 enveloppe | Contrôle du volume contre une enveloppe | Test d'appartenance d'un sommet au solide par parité d'un rayon de direction oblique fixe, tolérance de surface 1 mm ; point le plus défavorable = sommet le plus éloigné de la surface | `enveloppe.ts` (`controlerEnveloppe`) |
| C37 scripts | Exécuter un script personnel | `new Function("planche", …)` en mode strict dans un Worker isolé ; le résultat est relu par `lireModelePlanche` | `scripts.ts` (`executerScript`), `isolement-worker.ts` |
| C14 compression | GLB de présentation | Encodage sans perte `EXT_meshopt_compression` par l'encodeur `meshoptimizer`, chargé à la demande | `apps/web/src/modules/sandbox/planche/scene-compression.ts` |
| C42 synchronisation | Envoi des Planches, dessin à plusieurs | Dernier dessin seulement (les précédents sont dépassés) ; opérations envoyées une à une dans l'ordre et reportées sur ce que le serveur a enregistré (`reporterOperation`), même règle côté serveur | `synchro-serveur.ts`, `session-dessin.ts` |

## 2. Navigateur : Studio

| Composant | Calcul | Algorithme | Fichiers |
|---|---|---|---|
| C01 ordonnanceur | Choix de la tâche suivante | Deux classes (interactive, fond), concurrence 2 dont 1 au fond, priorité interactive ; déduplication par clé et empreinte ; remplacement ; résultat périmé si la révision source a changé | `studio/taches/ordonnanceur.ts` |
| C04 empreintes | Identité d'une demande dans la session | JSON stable puis FNV-1a 32 bits, accolé à la révision de session | `studio/taches/empreinte.ts` |
| C11 transferts | Passage des tampons au Worker | Dédoublonnage des `ArrayBuffer`, refus d'un tampon partagé, détaché ou déjà transféré (WeakSet) | `studio/taches/transferts.ts` |
| C02 Worker | Lecture DXF et IFC | Lecteurs écrits dans `atelier-model` (`lireIfcStudio`, lecture DXF) ; empreinte SHA-256 du texte lu (`studioSha256`) | `studio/workers/traitements.ts`, `studio/import/import-ifc-ui.ts`, `import-dxf-ui.ts`, `atelier-model/src/studio/ifc.ts`, `import-dxf.ts` |
| C12 projections | Maillage dérivé du document | Reconstruction incrémentale par morceaux : empreinte par objet et par dépendances, invalidation des seuls dépendants d'une édition, résultat identique au calcul complet | `atelier-model/src/studio/projections.ts` |
| C07 noyau exact | Booléens, épaississement, solidification exacts | OCCT (`occt-wasm`) par `@parcours/geometry-exact`, un emplacement dédié | `studio/exact/noyau-studio.ts`, `noyau-exact.worker.ts` |
| C05 ressources | Chargement des moteurs | Comptage des usages, libération après inactivité (OCCT : 5 min selon l'audit V2) | `studio/chargement/gestionnaire-ressources.ts` |
| C23 GPU | Libération des ressources three.js | Parcours des objets d'un groupe et `dispose` des géométries, matériaux et textures ; compteurs `renderer.info.memory` | `apps/web/src/lib/moteur-3d/ressources-gpu.ts` |

## 3. Navigateur : Atelier

| Composant | Calcul | Algorithme | Fichiers |
|---|---|---|---|
| C06 noyau exact | Opérations exactes, STEP | OCCT (`occt-wasm`) dans un Worker dédié, demandes numérotées, délais de chargement et d'opération | `atelier/nouveau/exact/moteur-exact.ts`, `exact.worker.ts` |
| C08 booléens | Booléens maillés de la Planche de l'Atelier | `manifold-3d` par adaptateur, types de `@parcours/planche-model` | `atelier/nouveau/planche/booleens-manifold.ts` |
| C13 scène 3D | Maillages et regroupement | Cache `WeakMap` des maillages (clé par objet), tampons groupés par niveau et par matériau (référence P.118 : 1 199 → 24 appels de dessin), table triangle vers objet pour la désignation | `atelier/nouveau/vue3d/scene3d.ts` |
| C39 documents | Vues et feuilles | `genererVue`, `composerFeuille` d'`atelier-model` (le détail des méthodes de dessin relève de l'Atelier, hors Compute) | `atelier/nouveau/documents/generation.worker.ts` |
| Vue Planche de l'Atelier | Position du soleil | Formule de déclinaison simplifiée (23,44° × sin(2π (jour − 81) / 365)), angle horaire de 15° par heure, sans équation du temps ni longitude | `atelier/nouveau/planche/vue-planche.ts` (`majSoleil`) |

## 4. Navigateur : stockage et cache

| Composant | Calcul | Algorithme | Fichiers |
|---|---|---|---|
| C15 | Persistance locale | Dexie (IndexedDB) ; migrations, quarantaine ; élagage après 30 jours (matrice de Dot) | `apps/web/src/lib/local-store.ts` |
| C16 | Cache des requêtes | Instantané TanStack regroupé (200 ms), âge maximal 14 jours, clé version et utilisateur | `lib/query-persister.ts`, `lib/project-cache-guard.ts` |
| C40 | Hors ligne | Cache du service worker pour l'application et le moteur de l'Atelier ; appels à l'API jamais mis en cache | `apps/web/public/sw.js` |

## 5. Serveur

| Composant | Calcul | Algorithme | Fichiers |
|---|---|---|---|
| C17 dérivés terrain | Altitude, pente, ombrage, courbes, couverture | Altitude convertie en COG par `gdal_translate -of COG` (DEFLATE), relue et comparée cellule à cellule ; pente par la méthode de Horn ; ombrage 315° / 45° ; courbes de niveau par carrés marchants ; valeur au point par cellule ou bilinéaire ; espacement métrique sur l'ellipsoïde WGS 84 ; couverture = union exacte des rectangles de cellules valides ; NoData jamais zéro | `apps/api/src/lib/geodata/terrain/derives.ts`, `packages/geodata-model/src/terrain/analyse.ts` |
| C17, C19 | Identité et intégrité | SHA-256 des entrées, des paramètres et de la version logicielle (idempotence) ; originaux adressés par empreinte, écritures atomiques | `traitement.ts`, `stockage.ts` |
| C18 exports | Découpe d'une emprise | `gdal_translate -projwin` en GeoTIFF DEFLATE ; intersection PostGIS (`ST_Intersection`) | `geodata/terrain/exports.ts` |
| C20 cache distant | Lecture COG distante | Lecture par plages HTTP en blocs, cache par version et ETag, éviction des blocs expirés puis LRU (quota visé 90 %) | `geodata/terrain/distant.ts` |
| C22, C43, C18 | Prise de travail | File PostgreSQL `FOR UPDATE SKIP LOCKED` ; courriels : 3 tentatives avec attente croissante et bail de 5 min ; acquisitions : bail renouvelé, reprise quand il expire | `mailer/outbox.ts`, `acquisitions/execution.ts`, `terrain/exports.ts` |
| C32 jobs Studio | Essai à portée de révision | Recalcul par le noyau exact du serveur ; confirmation refusée si la tête a changé (409 `essai_perime`) | `apps/api/src/lib/studio-jobs.ts` |
| C48 prix | Observations d'annonces | Chaîne archive, quarantaine, normalisation, rattachement territorial, dédoublonnage, instantané candidat, publication atomique ; même entrée et même méthode redonnent le même instantané | `geodata/prix/pipeline.ts` |
| C21 stockage objet | Dépôt et relecture | SHA-256, lecture en flux, `PutObjectCommand` (S3 compatible) | `stockage-objet/s3.ts` |

## 6. Doublons et écarts relevés

- **Position du soleil, deux formules.** NOAA dans `soleil-l5.ts` (Planche, F17) et déclinaison simplifiée dans la vue de l'Atelier. C'est l'entrée du lot B9 (« une implémentation, trois contextes »). Aucune des deux n'est utilisée par Studio ni GeoData à cette révision.
- **Booléens maillés, deux adaptateurs.** Même bibliothèque `manifold-3d`, deux types de modèle (`planche-model`, `sandbox-planche-model`) ; à comparer au lot B4, sans copier l'un sur l'autre (audit V2, C08).
- **OCCT, deux clients.** Atelier (C06) et Studio (C07) chargent le même `occt-wasm` par deux Workers aux politiques différentes (B4).
- **Empreintes.** FNV-1a 32 bits pour l'identité de session (C04, C12, et d'autres modules d'`atelier-model` selon la recherche) ; SHA-256 pour l'intégrité durable (C17, C19, C21, C02). L'audit V2 interdit déjà d'utiliser FNV comme clé durable.

## 7. Limites

- Les méthodes sont celles que le code déclare et applique ; aucune n'est vérifiée ici contre une référence (justesse) ni mesurée (lots B0d, B0f).
- Les algorithmes de dessin et de modélisation qui ne passent par aucun composant de calcul (outils de la Planche dans le fil principal, documents de l'Atelier, géométrie de Studio) ne sont pas détaillés ; une recherche par mots-clés en relève d'autres (subdivision de Catmull-Clark, courbes de Catmull-Rom, Delaunay, découpe de Sutherland-Hodgman, solveur de Newton, Douglas-Peucker), à rattacher si un lot de la voie B les touche.
