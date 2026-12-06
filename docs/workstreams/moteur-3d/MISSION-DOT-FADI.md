# MISSION DOT — FADI

Mandat 1.0, priorité stratégique, exécution Codex. Coordination [#682](https://github.com/RachEma-ux/Fadi/issues/682). Baseline de code vérifiée le 5 décembre 2026 : `main@3527869ef46efede158da3a7e3d0f0f2fc105e70`. Concept proposé : [#683](https://github.com/RachEma-ux/Fadi/pull/683) à `aa975a4f18fdba99d3d854fc7ea21eed5a0946f6`. Suivi de l'architecture partagée : [#558](https://github.com/RachEma-ux/Fadi/issues/558), [ADR-MOTEUR3D-01](../../continuity/decisions/ADR-MOTEUR3D-01.md), [#559](https://github.com/RachEma-ux/Fadi/pull/559) intégré.

## Sources et portée de l'audit

Sources dans le dépôt : règles AGENTS et CLAUDE, architecture et continuité, fiches moteur-3d et GeoData, concept GeoData versionné dans `Fadi Concept/Fadi Concept - GeoData.md`, [concept diagrammes](GEOSPATIAL-DIAGRAM-ENGINE.md), [complément des deux moteurs](3D-ENGINE-ET-COMPUTE-ENGINE.md), C2 Note 1 et fiches Plan de vol, Lecteur et Feuilles, C3 [Terrain du site](../../planche/reference/ecarts-fadi-terrain-site.md), scènes F14, [F17 lots 1–2](../../planche/lots/f17-lots-1-2.md) et [lots 0–3](../../planche/lots/f17-lots-0-3.md), Assistant Note 1 et sources natives F23, recette F22 `planche-fabrication.mjs`, protocole natif `protocole-extensions.ts`. La découverte des textes F14, F22, F23 et du SDK s'appuie sur ces documents et le code, en attendant les feuilles intégrales.

Références intégrales absentes des arbres examinés : `Fadi-Concept-Integration-3D-Compute-Geospatial-Diagram-IA-V1.md`, `Fadi-3D-Engine-et-Compute-Engine-V3.md`, `Fadi-Compute-Engine-Audit-V2.md`, `Fadi-Concept-GeoData-V3.md`, `Fadi-Plan-Integration-Transversal-V1.md`. CE-00 est repris en lecture seule sur les composants accessibles. La couverture originale C01–C31 et les décisions des versions privées restent à rapprocher.

La PR [#686](https://github.com/RachEma-ux/Fadi/pull/686), tête vérifiée `3433883604a930d2032cea4652a405077444cf16`, contient déjà un audit 8.0 du premier flux 2D, un contrat de contour et une vue de situation de zone. Son E2E Planche est rouge au relevé. Ce premier flux reste une contribution proposée. La PR [#688](https://github.com/RachEma-ux/Fadi/pull/688) touche le registre GeoData et doit être rapprochée des futurs contrats de source. [#679](https://github.com/RachEma-ux/Fadi/pull/679) touche le test de l'hôte des extensions. Les diffs de ces PR restent sous leurs branches.

## Matrice initiale des écarts

Les noms de tests de cette matrice sont des références de couverture, sauf lorsqu'une exécution est signalée dans STATUS.

| Exigence | Documentation | Code existant | Tests | Écart | Action |
| --- | --- | --- | --- | --- | --- |
| 00, CE-00, GDE-8.0 | #682/#683, audit local de #686 | `Ordonnanceur`, `HoteWorker`, `executeurHotes`, `studio-jobs.ts`, `stockage-objet/` | Ordonnanceur, pool, hôte, stockage | Inventaire C01–C31 et métriques intégrées à compléter | Relever responsabilités, frontières et modes de panne sur corpus comparables |
| 01, frontières | ADR-MOTEUR3D-01, complément #683 | `scripts/frontieres.json`, séparation des trois hôtes | `check-frontieres.test.mjs` | Contrat CE et portage C2 à décider | Figer seulement les décisions attestées et conserver la séquence #558 |
| 02, CE-01, GDE-8.1 | §4 du concept | `validerComposition` (`geodata-composition/1`), `DemandeTache`, `ResultatNonEngage` | Composition, ordonnanceur, hôte | Provenance et portée des droits encore propres aux hôtes | Définir un pilote de contrat par références versionnées, sans recopier les compositions |
| 03, étapes 2–6 | ADR-MOTEUR3D-01, C2 | Copies identiques `navigation.ts` Atelier/Sandbox, Studio `picking.ts` et `ressources-gpu.ts` | Navigation, recettes Atelier/Planche, `fadiMesures3D` | Primitives locales à mutualiser une à une | Navigation sur branche #558, puis picking/GPU après son jalon |
| 04, CE-02 à CE-08 | Complément Compute | Ordonnanceur interactif/fond, pools Workers, essais Studio persistés, exports terrain PostGIS, stockage objet | Concurrence, délai, annulation, droits et stockage dans les suites natives | Aucun registre transversal confirmé, cache et stockage ont des durées et clés différentes | Comparer exécuteurs interactifs et durables, définir un seul adaptateur pilote après CE-01 |
| 05, GDE-8.4 | C3, ADR repères, GeoData | `terrain-site.ts`, `geodata/etudes.ts`, IFC Planche | `terrain-site.test.ts`, `planche-terrain.mjs` | Recette commune terrain/parcelle/BIM et verticalité à prouver | Préserver WGS84, vertical déclaré et local dans le pont |
| 06, GDE-01 à 14 | #682/#683, tests T01–T12 | `Composition`, styles, révision des zones, plan 2D proposé #686 | `diagramme-zone.test.ts` proposé, E2E P.118 du contour | Résultats immuables, 3D, interaction, mise à jour et transfert à intégrer | Préserver les 14 exigences et 12 sous-lots de la spécification |
| 07, familles | Catalogue des 36 familles | Terrain, étude solaire F17, niveaux, métrés selon les hôtes | F17, terrain, métrés | Couverture et données qualifiées par famille à établir | Inventorier les gabarits et confirmer disponibilité, méthode et exemple par famille |
| 08, GeoData | Concept GeoData, plan d'implémentation | API `geodata/etudes.ts` et `exports.ts`, MapLibre, registre proposé #688 | `geodata.mjs`, recette P.118 dans #686 | Parité ArchiMap et transmission à Studio à prouver | Appuyer l'intégration sur sources et versions natives |
| 09, Studio | #682, étude de site et économique | Studio ordonnanceur/jobs, F17 `diagrammeSolaire3D`, `positionSoleil` | `etude-solaire.test.ts`, `ensoleillement.test.ts` | Connexion des 2 cartes au flux vérifié à établir | Réemployer le calcul F17 par un adaptateur avec provenance |
| 10, Atelier/Planche | Architecture, BIM, C3 | Scènes, modèles natifs et repères propres aux hôtes | Recettes IFC, terrain et modèle | Superposition et picking stable à éprouver | Lier les identifiants natifs au résultat du lot 05 |
| 11, C2 et F14 | C2 Note 1, fiches lecteur et scènes | `lecteur-presentation.tsx`, `scenes-liste.ts` | E2E lecteur/scènes | Portage lecteur et animation de couches à qualifier | Réutiliser les scènes et préserver le mode de publication |
| 12, IA/MCP | Assistant Note 1, F23, SDK/protocole | `mcp-planche.ts`, `mcp-studio.ts`, `agents-mcp.ts`, protocole extensions | `agents-mcp.test.ts`, `protocole-extensions.test.ts` | Calcul/diagramme/proposition et politique d'autorisation à spécifier | Cartographier consultation, proposition, simulation, validation et écriture avant chaque outil |
| 13, références | #682 et Igloo Note 1 | MapLibre, lecteur C2, compositions | Preuves internes ci-dessus | Identité/licence/écarts ArchiMap, Igloo.inc, Pascal Editor, Architectural Concept Design, OpenConstructionERP à vérifier | Audit de références indépendant |
| 14, Parcours | Parcours V5, architecture | Portfolio et organisation native des étapes | Recette `parcours-scenario.mjs` | Transfert versionné des études et scènes à prouver | Ajouter des références de résultats validés en conservant les 21 étapes |
| 15, exports | C2 D, F22, GDE-11 | `geodata/exports.ts`, `fabrication.ts`, lecteur C2 | Recettes GeoData et fabrication | Couverture unité/ID/provenance par format à mesurer | Vérifier droits et attributions avant export composé |
| 16, robustesse | ADR 3D, T08/T10, garde DB-3 | Métriques `window.fadiMesures3D`, télémétrie des tâches | E2E Atelier, preuves pool | Baseline actuelle mobile/CPU/GPU/mémoire non mesurée dans ce lot | Mesurer au SHA fixé avant toute promesse de budget |
| 17, P.118 | #682 et preuves #686 | Contour P.118 de source API, modèles natifs, recettes Atelier | Recette de contour proposée, `parcours-scenario.mjs` | Enchaînement complet et valeurs métier restent à vérifier sur source | Recette jetable autorisée, versions exactes et preuves par étape |

## Caractérisation CE-00 en lecture seule

| Mécanisme | Signal de réemploi et limite |
| --- | --- |
| Studio navigateur | `Ordonnanceur` distingue interaction et fond, remplace une tâche de même clé, transmet l’annulation, protège l’engagement par la révision et ignore les réponses périmées. `executeurHotes` s’appuie sur `HoteWorker`. Candidat pour le pilote interactif après qualification du contrat. |
| Studio serveur | `creerEssaiStudio` vérifie droits, portée et révision sous transaction, puis exécute l’essai et persiste un résultat `termine` ou `echec`. Ce chemin fournit un exemple d’essai révisé et confirmé. Il ne démontre pas un consommateur asynchrone de jobs. |
| GeoData durable | `apps/api/src/lib/geodata/terrain/exports.ts` réserve un export terrain en attente via PostgreSQL et `FOR UPDATE SKIP LOCKED`. Les contraintes de reprise et d’autorisation doivent être caractérisées sur ce flux avant une adaptation générique. |
| Cache de géométrie et ressources GPU | `Scene3D.cache` utilise une `WeakMap` par objet et une clé de maillage. `scene-rendu.ts` maintient les objets Three incrémentalement. Les durées de vie et métriques de rendu restent distinctes d’une révision de calcul persistée. |
| Stockage | `cleObjet` adresse les fichiers par espace et SHA-256. `reprendreFichiers` vérifie taille et empreinte après relecture puis met à jour la ligne sous conditions. Les espaces existants et les droits sont à qualifier avant d’y inscrire un nouvel artefact Compute. |

Pour CE-01, conserver la méthode et sa version, les révisions sources et l’origine de l’artefact au passage de frontière. La clé de remplacement d’un job interactif ne suffit pas à définir une identité de résultat durable. Prouver en particulier l’invalidation par révision, méthode et portée d’accès.

## Dépendances et risques

```mermaid
flowchart LR
  GeoData --> Références
  Atelier --> Références
  Planche --> Références
  Références --> Studio
  Références --> Diagrammes
  Studio --> Compute
  Compute --> Résultats
  Résultats --> Diagrammes
  Diagrammes --> Rendu3D["3D Engine / adaptateurs 2D"]
  Diagrammes --> PrésentationC2
  Studio --> Portfolio["Parcours / Portfolio"]
  PrésentationC2 --> Portfolio
  Agents["IA et MCP contrôlés"] --> Studio
```

| Risque | Contrôle |
| --- | --- |
| Écraser le flux 2D de #686 ou le registre #688 | Diff par PR et contrôle des contrats avant toute extraction. |
| Mélanger repères horizontaux et verticaux | Documenter source, transformation, tolérance, unité et référentiel vertical. |
| Réutiliser un cache après changement de révision ou de droits | Tester clés, invalidation et droits côté serveur, et isoler les caches de session des artefacts durables. |
| Charger Three dès l'entrée ou changer la navigation | Garde de frontière, inspection du paquet initial, mesures P.118 et recettes des hôtes. |
| Élargir les permissions du MCP | Tests des refus, vérification côté serveur et actes d'écriture derrière validation. |
| Attribuer un gain non mesuré ou une conformité structurelle | Baseline comparable et qualification explicite des résultats. |

## Pilotage

| Lot | Exigences | Branche | PR | Avancement | CI | Blocage | Prochaine action |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 00 | CE-00, GDE-8.0 | docs/682-mission-dot | #689 | Audit initial | À relever | Références intégrales, baseline | Caractérisation du Compute et mesures |
| 01–02 | Frontières, CE-01, GDE-8.1 | À dédier | #683 pour le concept | ADR 3D acceptée, extension proposée | Voir #683 | Contrats à qualifier | Choisir le pilote réutilisant les types |
| 03 | MOTEUR_3D-02 à 06 | feat/558-navigation-partagee | #690 | Navigation en première tranche | À relever | Jalons suivants distincts | Vérifier les hôtes puis avancer vers picking/GPU |
| 04–05 | CE-02 à 08, repères | À dédier | #682 | À qualifier | — | CE-01 et preuve BIM–GIS | Pilotes exécuteurs et C3 |
| 06–08 | GDE et GeoData | feat/682-diagramme-2d | #686, #688 | Premier plan 2D proposé | Voir #686 | Dépendances 3D, droits et données | Préserver flux 2D et compléter le contrat |
| 09–12 | Studio, BIM, C2, MCP | À dédier | #682 | Réemploi à qualifier | — | Calcul, références, autorisations | Connecter chaque hôte avec une recette |
| 13 | Veille | À dédier | #682 | À faire | — | Licences à vérifier | Matrice de références |
| 14–17 | Portfolio, exports, mesures, P.118 | À dédier | #682 | À faire | — | Incréments précédents et données de recette | Prouver le flux complet |

L'état et la couverture de chaque lot se fondent sur les exigences et preuves recensées. Les 20 critères d'acceptation globaux ainsi que GDE-01 à GDE-14, T01–T12 et la séquence 8.0–8.11 restent les références de clôture.
