# CE-00, lot B0a : inventaire des mécanismes de calcul (C01 à C48)

| Référence | Valeur |
|---|---|
| Plan | `analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`, §3, lot B0a |
| Révision inspectée | `main@743dbb78` (6 décembre 2026) |
| Méthode | Lecture du code à cette révision ; recherche par motifs (`new Worker(`, `setInterval(`, `SKIP LOCKED`, verrous consultatifs, `spawn` / `execFile`, `serviceWorker`) ; aucune exécution, aucun accès à la préproduction |
| Sources reprises | Audit Compute V2 (C01–C34, dossier du projet), matrice C01–C31 de Dot (branche `claude/project-thread-38ykf3-ce00`, tête `bc3a7f6a`, non fusionnée), section « Caractérisation CE-00 » de `../MISSION-DOT-FADI.md` |
| Statut | Inventaire en lecture seule. Il ne qualifie aucun comportement par mesure (lots B0d, B0e) et ne décide d'aucun contrat (lot B1) |

Un mécanisme est retenu s'il exécute un calcul hors du fil d'interaction, s'il met une tâche en file, s'il tourne sur une minuterie, s'il réserve une ressource partagée par verrou ou s'il garde un résultat calculé en cache. Les fichiers sont donnés par leur chemin à la révision inspectée ; « Appelants » renvoie au graphe [B0B](B0B-GRAPHE-DEPENDANCES.md).

## 1. Composants de l'audit V2 (C01–C34), vérifiés à `main@743dbb78`

Tous les fichiers cités par l'audit existent encore, sauf celui de C23, déplacé. La colonne « Écart » ne relève que ce qui a changé depuis l'audit ou ce que l'audit ne disait pas.

| ID | Composant | Fichiers à `743dbb78` | Plan d'exécution | Écart avec l'audit V2 et la matrice de Dot |
|---|---|---|---|---|
| C01 | Ordonnanceur Studio | `apps/web/src/modules/studio/taches/ordonnanceur.ts` | Navigateur, fil principal (file en mémoire) | Aucun |
| C02 | Hôte de Worker Studio | `studio/workers/hote-worker.ts`, `studio.worker.ts`, `protocole.ts`, `traitements.ts` | Worker navigateur | Le Worker exécute la lecture DXF et IFC (`lireDxf`, `lireIfc` de `atelier-model`) |
| C03 | Pool Studio | `studio/taches/pool-studio.ts` | Navigateur, deux Workers `fadi-studio-1` et `-2` | Aucun |
| C04 | Empreintes de session | `studio/taches/empreinte.ts` | Fil principal, synchrone | Aucun |
| C05 | Cycle de vie des ressources | `studio/chargement/gestionnaire-ressources.ts`, `ressources-studio.ts` | Fil principal | Aucun |
| C06 | OCCT Atelier | `atelier/nouveau/exact/moteur-exact.ts`, `exact.worker.ts` | Worker `fadi-noyau-exact` | Aucun |
| C07 | OCCT Studio | `studio/exact/noyau-studio.ts`, `noyau-exact.worker.ts` | Worker `fadi-studio-noyau-exact` | Aucun |
| C08 | Booléens Manifold | `atelier/nouveau/planche/booleens-manifold.ts`, `sandbox/planche/booleens-manifold.ts` | Fil principal, WASM chargé à la demande | Deux paquets de types distincts : `@parcours/planche-model` (Atelier) et `@parcours/sandbox-planche-model` (Sandbox) |
| C09 | Import Planche | `sandbox/planche/import-hors-fil.ts`, `import-planche.worker.ts` | Worker `fadi-planche-import` | Le Worker fait aussi l'allègement à l'import (`allegerScene`, F15 lot 2) |
| C10 | Réduction et scan | `sandbox/planche/reduction-hors-fil.ts`, `reduction-maillage.worker.ts`, `murs-scan-hors-fil.ts`, `murs-scan.worker.ts` | Workers `fadi-planche-reduction`, `fadi-planche-murs-scan` | Aucun |
| C11 | Transferts mémoire | `studio/taches/transferts.ts` | Navigateur | Aucun |
| C12 | Cache de projections Studio | `packages/atelier-model/src/studio/projections.ts` | Modèle pur, appelé par huit modules d'`atelier-model` | Aucun |
| C13 | Cache géométrie Atelier | `atelier/nouveau/vue3d/scene3d.ts` | Fil principal | Aucun |
| C14 | Compression de présentation | `sandbox/planche/scene-compression.ts` | Fil principal, `meshoptimizer` | Aucun |
| C15 | Persistance locale | `apps/web/src/lib/local-store.ts` | IndexedDB (Dexie) | 18 modules appelants, dont la file de commandes de l'Atelier (C41) |
| C16 | Cache API persistant | `lib/query-persister.ts`, `lib/project-cache-guard.ts` | Navigateur | Aucun |
| C17 | Traitements terrain | `apps/api/src/lib/geodata/terrain/traitement.ts`, `derives.ts` | Processus `terrain-worker`, GDAL par `execFile` | Verrou de version : `pg_advisory_lock` (verrou de session) en plus de `FOR UPDATE` |
| C18 | Exports terrain | `geodata/terrain/exports.ts` | Processus `terrain-worker`, file `FOR UPDATE SKIP LOCKED`, `gdal_translate` par `execFile` | Aucun |
| C19 | Fichiers terrain | `geodata/terrain/stockage.ts` | Serveur | Appelé aussi par les acquisitions (C43) |
| C20 | Cache terrain distant | `geodata/terrain/distant.ts` | Service `terrain-distant` (port 3002 par défaut) | L'éviction tourne toutes les 10 min (C47) |
| C21 | Stockage objet | `lib/stockage-objet/config.ts`, `s3.ts`, `db/fichiers-vers-objet.ts` | Serveur | Aucun |
| C22 | Outbox des courriels | `lib/mailer/outbox.ts` | Processus API, file `SKIP LOCKED` | Aucun |
| C23 | Ressources GPU | **`apps/web/src/lib/moteur-3d/ressources-gpu.ts`** | Fil principal, three.js | Déplacé de `studio/vue3d/` vers `lib/moteur-3d/` (étape 3 du noyau 3D) ; appelé par `Vue3DStudio.tsx`, `scene-rendu.ts`, `comparaison-optimisation.ts` |
| C24 | Déploiement | `deploy/preprod/compose.yml` | Conteneurs `app`, `terrain-worker` | Non inspecté au-delà de la présence des services (lot B0e) |
| C25 | Lecteur de présentation C2 | `sandbox/planche/lecteur-presentation.tsx`, `packages/sandbox-planche-model/src/lecteur-presentation.ts` | Fil principal, minuterie d'affichage (`setInterval`) | Aucun |
| C26 | Scène de présentation C2 | `sandbox/planche/panneau-scene-presentation.tsx` | Fil principal | Aucun |
| C27 | Publication C2 | `apps/api/src/routes/sandbox-presentations.ts`, `sandbox/presentation/PagePresentation.tsx` | Serveur et navigateur | Aucun |
| C28 | Scènes F14 | `sandbox/planche/liste-scenes.tsx` | Fil principal | Interface seulement, aucun calcul ; gardé pour l'identifiant |
| C29 | MCP Planche F23 | `routes/mcp-planche.ts`, `lib/sandbox-agents.ts`, `packages/sandbox-planche-model/src/agents-mcp.ts` | Serveur | Aucun |
| C30 | Propositions F23 | `sandbox/planche/panneau-propositions.tsx` | Fil principal | Aucun |
| C31 | Étude solaire F17 | `packages/sandbox-planche-model/src/etude-solaire.ts`, `soleil-l5.ts` (recette `apps/web/e2e/planche-etude-solaire.mjs`) | Modèle pur | L'audit citait la recette ; les fichiers de calcul sont `etude-solaire.ts` et `soleil-l5.ts`, appelés par sept modules du modèle |
| C32 | Jobs serveur Studio | `apps/api/src/lib/studio-jobs.ts` | Processus API | Aucun |
| C33 | Import automatique GeoData | `apps/api/src/lib/geodata/import-auto.ts` | Processus enfant (`spawn`) au démarrage, `pg_try_advisory_lock` | Aucun |
| C34 | Tâches de compte | `apps/api/src/lib/account-jobs.ts`, `db/account-jobs.ts` | Processus API, minuteries courriel 5 s et horaire | Lance aussi la purge technique (C46) |

## 2. Mécanismes non recensés par l'audit V2 (C35 à C48)

Trouvés par la recherche demandée au §7.1 de l'audit (minuteries, files, workers dédiés). Numérotation continue, à confirmer au lot B1.

| ID | Mécanisme | Fichiers | Plan d'exécution | Comportement relevé dans le code |
|---|---|---|---|---|
| C35 | Ensoleillement et irradiation hors fil (F17 lots 3 à 6) | `sandbox/planche/ensoleillement-hors-fil.ts`, `irradiation-hors-fil.ts`, `ensoleillement.worker.ts` | Worker `fadi-planche-ensoleillement` et `fadi-planche-irradiation` (même fichier de Worker) | Un calcul à la fois, avancement remonté ; « Annuler » arrête le Worker et rend `null` : aucun résultat partiel n'est posé |
| C36 | Contrôle d'enveloppe hors fil (cas 4, étape 7c) | `sandbox/planche/controle-enveloppe.ts`, `enveloppe-planche.worker.ts` | Worker `fadi-planche-enveloppe`, créé à la première demande | Une demande plus récente rend les précédentes caduques : seul le dernier résultat est rendu |
| C37 | Scripts personnels | `sandbox/planche/scripts-execution.ts`, `scripts-planche.worker.ts`, `isolement-worker.ts` | Worker `fadi-sandbox-scripts`, un par exécution | Le Worker reçoit une copie du modèle, est arrêté dès la réponse ou après `DELAI_SCRIPT_MS` ; le modèle rendu est relu (`lireModelePlanche`) avant d'être proposé. Isolement : politique de contenu `connect-src 'none'` et retrait des fonctions de réseau et de stockage |
| C38 | Hôte d'extensions | `sandbox/planche/hote-extensions.ts`, `extension-planche.worker.ts` | Worker `fadi-planche-extension`, démarré au premier appel | Appels un par un, délai par appel (5 s pour une commande, 1 s pour un événement), même isolement que C37 |
| C39 | Génération des documents Atelier | `atelier/nouveau/documents/generation-client.ts`, `generation.worker.ts` | Worker `fadi-documents`, une instance | Demandes numérotées ; repli dans le fil principal si les Workers manquent |
| C40 | Service worker hors ligne | `apps/web/public/sw.js` (enregistré par `main.tsx`) | Service worker | Sert l'application et le moteur de l'Atelier depuis le cache ; n'intercepte jamais les appels à l'API |
| C41 | File de commandes de l'Atelier | `atelier/bus/atelier-client.ts` | Navigateur, file Dexie (C15), minuterie de 60 s pour le journal | Chaque lot validé localement entre dans une file par `requestId`, envoyée dans l'ordre ; la réponse du serveur fait autorité |
| C42 | Envoi des Planches et dessin à plusieurs | `sandbox/planche/synchro-serveur.ts`, `session-dessin.ts` (reprise toutes les 30 s dans `Planche.tsx`) | Navigateur | Un envoi à la fois, seul le dernier dessin part ; en conflit ou en refus, rien n'est renvoyé avant le choix de la personne. Session de dessin : opérations envoyées une à une dans l'ordre, éphémères limités à dix envois par seconde |
| C43 | Acquisitions GeoData (SU-5) | `apps/api/src/lib/geodata/acquisitions/execution.ts`, `plans.ts` | Processus `terrain-worker` (`--continu`), file `FOR UPDATE SKIP LOCKED` avec bail renouvelé (`setInterval`), préparateur en processus enfant (`spawn`) | Bail expiré : l'exécution revient à la file ; la porte de qualification est réévaluée sur la base avant de travailler |
| C44 | Canal temps réel | `apps/api/src/lib/temps-reel-canal.ts` | Processus API, cinq minuteries : battement et revalidation des deux concentrateurs, plus une tâche par minute (mesures agrégées, purge, expiration des sessions de dessin sans connexion) | Montée de protocole acceptée seulement sur `/temps-reel` avec session valable ; minuteries libérées à l'arrêt (`unref`) |
| C45 | Surveillance d'exploitation Studio | `apps/api/src/lib/studio-surveillance-db.ts` | Processus API, toutes les 60 s | Compte les jobs Studio et la file des courriels ; aucune donnée de projet lue |
| C46 | Purge des données techniques (BD-6.1) | `apps/api/src/lib/retention-technique.ts` | Lancée par C34, `pg_try_advisory_lock` (une instance) | Efface sessions expirées, jetons utilisés et lignes de courriels traitées |
| C47 | Commande d'administration du terrain | `apps/api/src/db/geodata-terrain.ts` | Ligne de commande ; mode `--continu` = travailleur terrain (C17, C18, C43) ; mode service distant : éviction du cache toutes les 10 min | Point d'entrée des processus serveur de calcul terrain |
| C48 | Chaîne des prix GeoData | `apps/api/src/lib/geodata/prix/pipeline.ts` | Processus API, transactions avec `pg_advisory_xact_lock` et `FOR UPDATE` | Archive, quarantaine, normalisation, rattachement, dédoublonnage, instantané, publication atomique ; même entrée et même méthode redonnent le même instantané |

## 3. Verrous et réservations côté serveur

Relevé des primitives de concurrence PostgreSQL (hors tests). Ce ne sont pas des moteurs de calcul, mais toute exécution durable (lots B5, B6) devra composer avec elles.

| Primitive | Fichiers |
|---|---|
| File `FOR UPDATE SKIP LOCKED` (prise de travail) | `mailer/outbox.ts` (C22), `geodata/terrain/exports.ts` (C18), `geodata/acquisitions/execution.ts` (C43) |
| Verrou consultatif de session (`pg_advisory_lock`) | `geodata/terrain/traitement.ts` (C17), `geodata/terrain/import.ts`, `db/appliquer-schema.ts`, `db/schema-migrations.ts` |
| Verrou consultatif essayé (`pg_try_advisory_lock`, une instance) | `geodata/import-auto.ts` (C33), `retention-technique.ts` (C46), `db/geodata-reference.ts` |
| Verrou consultatif de transaction (`pg_advisory_xact_lock`) | `admin-eligibility.ts`, `studio-illustrations.ts`, `geodata/registre-sources.ts`, `geodata/champs.ts`, `geodata/prix/pipeline.ts` (C48), `geodata/prix/officielles.ts`, `geodata/disponibilite.ts`, `geodata/colorgram.ts`, `geodata/archive-fichiers.ts`, `geodata/acquisitions/plans.ts`, `db/geodata-reference.ts`, `db/catalogues-chargement.ts`, `routes/organizations.ts`, `routes/sandbox-planches.ts`, `routes/geodata/colorgram.ts` |

## 4. Minuteries hors calcul (écartées)

Ces minuteries existent mais ne lancent aucun calcul ; elles sont listées pour que la recherche soit vérifiable.

| Fichier | Rôle |
|---|---|
| `components/EditingLockControl.tsx` | Prolonge la réservation d'édition d'un projet toutes les 5 min |
| `atelier/bus/etat-projet.ts` | Relit l'état du projet toutes les 3 s |
| `studio/variante/AvisRevision.tsx` | Relit la tête de révision toutes les 30 s |
| `projets-sources/ParcelleTool.tsx` | Transmet l'état de l'outil Parcelle toutes les 1,5 s |
| `geodata/panneaux/Champs.tsx`, `studio/exigences/PanneauExigences.tsx`, `studio/VariantWorkspace.tsx` | Horloges d'affichage (1 s) |

## 5. Limites

- La recherche par motifs ne prouve pas l'absence d'un autre mécanisme : un calcul synchrone lourd dans le fil principal, sans Worker ni minuterie, n'est pas repéré par ces motifs (le lot B0c en relève une partie par module).
- Aucun comportement n'est mesuré ici (nombre de Workers simultanés, mémoire, délais réels) : lots B0d et B0e.
- La couverture de tests de chaque composant relève du lot B0f.
- Les identifiants C35 à C48 sont proposés par ce lot ; leur adoption revient à la validation de B0.
