# CE-06 — Registre des caches et artefacts

## 1. Périmètre

Relevé B6b des caches et artefacts déjà en usage sur la base intégrée `f1c5e890`. L’entrée de rétention `studio-jobs` reprend la politique B6c fusionnée dans #805. Les clés ci-dessous sont celles du code en place. Le contrat `CleCalcul` a deux consommateurs (25 décembre 2026) : les aperçus de documents de l’Atelier et l’image d’un champ GeoData (§4, Navigateur). [Mandat B6a/B6b](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805) · [Contrat Compute](../../../continuity/decisions/ADR-COMPUTE-01.md) · [Visa B6c](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475555928)

- **Session** désigne une mémoire volatile de page, de Worker ou de processus serveur. Chaque instance a ses propres entrées. Une clé d’objet `WeakMap` suit la portée de l’objet en mémoire.
- **Durable** désigne ici un support qui survit à l’arrêt du processus. Un cache sur disque reste reconstituable selon sa source. Un fichier dérivé, ses références PostgreSQL et les éventuels objets associés ont des obligations de conservation propres.
- **Hors ligne** désigne un support persistant côté navigateur. Les éléments reconstruisibles, les brouillons et les écritures à synchroniser ont des mécanismes différents. Les droits effectifs de la ressource restent ceux contrôlés par les routes. Un appareil déconnecté ne voit le retrait d’un accès qu’à la relecture ou à l’oubli local prévu par le code.

## 2. Rétention technique

### `studio-jobs` — B6c

| Aspect | Règle |
| --- | --- |
| Données | Lignes techniques `studio_jobs` dans PostgreSQL. La catégorie conserve la portée et les droits Studio existants. |
| Activation | L'administrateur peut renseigner `FADI_RETENTION_STUDIO_JOBS_JOURS` dans l'environnement. Sans durée configurée, la catégorie est désactivée et sa requête de purge n'est pas lancée. La durée est le seul réglage propre à la catégorie. |
| Éligibilité | Essais de commande en échec final ou abandonnés, avec date de fin, échus au regard du dernier événement du job et sans référence à conserver. |
| Conservation | Jobs actifs, en reprise, confirmables, de simulation ou liés à une migration ou à un événement de révision. Les données, résultats et références des jobs conservés restent intacts. |
| Exploitation | Même boucle de rétention technique, même cadence, même taille de lot et même verrou consultatif `fadi:retention-technique`. Le bilan expose un compteur agrégé. |
| Preuve | L'essai de conservation sur base attestée relève de DB-3 en CI. Il vérifie l'inertie sans durée puis la suppression des seules lignes éligibles et la conservation des lignes protégées. Les preuves de restauration relèvent de B6d. |
| Intégration | B6c passe après B5 dans la file de fusion. Le développement B6c et son contrôle local sont autorisés. |

Sources de l'inscription [fiche de mission B6c](../../../../analyses/missions/voie-b-lot-6c-mission.md) · [rétention technique](../../../../apps/api/src/lib/retention-technique.ts) · [jobs Studio](../../../../apps/api/src/lib/studio-jobs.ts) · [schéma PostgreSQL](../../../../apps/api/src/db/init.sql) · [ordre de file B5, PR #753](https://github.com/RachEma-ux/Fadi/pull/753) · [autorisation B6c](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7477932522)

## 3. Inventaire des Map et WeakMap de module

La table indexe les `Map` et `WeakMap` déclarés au niveau module dont l’identifiant contient `cache`, quelle que soit la casse. Le test lit les sources TypeScript et JavaScript d’exécution sous `apps/*/src` et `packages/*/src`, hors tests, déclarations de types et fixtures. Le chemin et l’identifiant renvoient au propriétaire du cache. Les entrées sont volatiles. [Test d’inventaire](../../../../apps/web/src/lib/calcul/registre-caches.test.ts)

| Chemin | Identifiant | Clé, portée et invalidation |
| --- | --- | --- |
| `apps/api/src/lib/fuseau-solaire.ts` | `cache` | Table UTC du fuseau solaire (F17) par zone IANA et année, calculée sur la base de fuseaux locale qualifiée du serveur ; aucune coordonnée ni donnée de projet. Une source injectée (tests) n'est jamais mise en cache. Retrait de la plus ancienne insertion à partir de 24 entrées (`MAX_CACHE`). |
| `apps/api/src/lib/geodata/terrain/empreinte-derive.ts` | `cache` | Empreinte SHA-256 d’un dérivé terrain par signature du fichier (chemin, périphérique, inode, taille, mtime et ctime en ns). Un fichier modifié pendant le calcul n’est pas gardé ; l’appelant garde son contrôle avant et après lecture. Retrait de l’entrée la moins récemment servie au-delà de 32 entrées. |
| `apps/api/src/lib/geodata/terrain/services.ts` | `cacheTuiles` | PNG par identifiant de version source, style, plage effective et coordonnées `z/x/y`. La route vérifie la source publiée et le droit `tuiles` avant la lecture. Retrait de la plus ancienne insertion à partir de 512 entrées et remise à zéro par `invaliderCaches`. |
| `apps/api/src/lib/geodata/triangulation-calques.ts` | `cacheTriangulations` | Issue de la triangulation des surfaces L02 d’un calque (GDE-L11, axonométrie et GLB) : maillage, ou refus du calcul lui-même (découpage, délai, mémoire, sommets). Clé : référence canonique du résultat relu (identifiant, version, empreinte) et identifiant de couche ; les WKB d’un résultat figé ne changent pas. Calculé hors transaction, après les contrôles de droits et de qualification de la lecture, puis relu à la reprise. « Indisponible » (rien calculé) n’est pas gardé. Retrait de la plus ancienne insertion à partir de 16 entrées. |
| `apps/api/src/routes/geodata/cog-diagramme.ts` | `cache` | Contrôle d’un COG de terrain (empreinte relue, lisibilité) par signature du fichier (chemin absolu, périphérique, inode, taille, mtime et ctime en ns) et empreinte de référence. Le résultat d’une reprise est gardé à part par identité du contrôle (`WeakMap`). Retrait de la plus ancienne insertion à partir de 128 entrées ; un fichier remplacé change de signature. |
| `apps/api/src/routes/geodata/consultation.ts` | `cacheCategories` | Rangs de couleur par identifiant de couche au contenu figé. La route vérifie la consultation dans l’espace avant la lecture. Retrait de la plus ancienne insertion à partir de 50 couches. |
| `apps/api/src/routes/geodata/sites.ts` | `cache` | Booléen « site privé actif » calculé sur l’espace personnel par identifiant du compte. L’intergiciel utilise le compte authentifié. Relecture après 5 secondes, suppression de l’entrée via `oublier` lors des mutations concernées et remise à zéro si la taille dépasse 10 000 avant insertion. |
| `packages/atelier-model/src/raccords.ts` | `cache` | Raccords des murs par identité de la collection `etat.objets`, puis niveau. Calcul sur le modèle présent. Une collection remplacée a une entrée distincte. |
| `packages/atelier-model/src/raccords.ts` | `cacheCroisements` | Croisements de murs par identité de la collection `etat.objets`, puis niveau. Une collection remplacée a une entrée distincte. |
| `packages/planche-model/src/outils/selection.ts` | `caches` | Arêtes et faces en coordonnées monde par identité du `Modele`. Un nouvel objet modèle est recalculé. |
| `packages/planche-model/src/outils/texte-3d.ts` | `cache` | Faces locales par tuple texte, hauteur, plein et extrusion sérialisé en JSON. Le placement du texte est calculé à part. Le cache entier est vidé si sa taille dépasse 32 avant insertion. |
| `packages/planche-model/src/police-geometrique.ts` | `CACHE` | Glyphe calculé par caractère mis en majuscule, à partir de la police intégrée. Les entrées restent en mémoire pendant la vie de l’instance du module. Seul un caractère de la police intégrée est gardé : le cache ne dépasse pas la taille de cet alphabet. |
| `packages/sandbox-planche-model/src/outils/selection.ts` | `caches` | Arêtes et faces en coordonnées monde par identité du `Modele`, puis état des travaux. Un nouvel objet modèle, ou un état absent des entrées, est recalculé. |
| `packages/sandbox-planche-model/src/outils/texte-3d.ts` | `cache` | Faces locales par tuple texte, hauteur, plein et extrusion sérialisé en JSON. Le placement du texte est calculé à part. Le cache entier est vidé si sa taille dépasse 32 avant insertion. |
| `packages/sandbox-planche-model/src/police-geometrique.ts` | `CACHE` | Glyphe calculé par caractère mis en majuscule, à partir de la police intégrée. Les entrées restent en mémoire pendant la vie de l’instance du module. Seul un caractère de la police intégrée est gardé : le cache ne dépasse pas la taille de cet alphabet. |

## 4. Autres mécanismes de cache et artefacts

### Navigateur

| Mécanisme | Source, identité et accès | Invalidation ou conservation en place |
| --- | --- | --- |
| **Session · Maillage de la scène Atelier** | Chaque scène possède un `WeakMap` par identité d’occurrence. La clé comparée avant réutilisation inclut les niveaux et, selon l’objet, les raccords et les ouvertures ou les paramètres du mur hôte. | Une occurrence ou une clé différente déclenche un nouveau maillage. La mémoire est propre à la scène qui a reçu le modèle à afficher. [Scène Atelier](../../../../apps/web/src/modules/atelier/nouveau/vue3d/scene3d.ts) |
| **Session · Aperçus des documents de l’Atelier** | `generation-client.ts` garde un seul résultat par canal (vue, feuille, comparaison), sous sa `CleCalcul` : nature, version du calcul, définition, empreinte des entrées, révision d’une feuille, traits externes, projet. | La même clé relit le résultat. Une version du calcul différente recalcule. La version est `VERSION_CALCUL_DESSINS`, aussi portée par l’empreinte du catalogue : un document produit avec un calcul antérieur est dit périmé. La première version n’est pas nommée dans l’empreinte, les documents déjà produits gardent la leur. Un essai fige les octets de chaque version. [Client](../../../../apps/web/src/modules/atelier/nouveau/documents/generation-client.ts) · [Version](../../../../packages/atelier-model/src/documents/version-calcul.ts) |
| **Session · Image d’un champ GeoData** | `champ-image-hors-fil.ts` garde la dernière image, sous sa `CleCalcul` : nature, `VERSION_CHAMP_IMAGE`, couche et révision, pas, bornes, repère, unité. | La même clé relit l’image. Une version ou une clé différente recalcule. Un essai fige les octets de chaque version. [Client](../../../../apps/web/src/modules/geodata/champ-image-hors-fil.ts) |
| **Session · Scène de présentation de la Planche** | `scene-presentation-hors-fil.ts` garde, par identité du modèle et par nom de dessin, la scène préparée, et par identité de version sa compression. Panneau, lecteur et publication les partagent. | Un pas du dessin ou un autre nom prépare une nouvelle scène. Un échec n’est jamais gardé. Clés faibles : un dessin abandonné libère sa scène. [Préparation](../../../../apps/web/src/modules/sandbox/planche/scene-presentation-hors-fil.ts) |
| **Hors ligne · TanStack Query** | Lectures serveur réussies déshydratées dans `keyValue`, sous `fadi-queries-1`. Le `buster` combine la version et l’utilisateur connu au chargement. Les premières clés exclues sont listées dans `NON_PERSISTED_QUERIES`. | Âge maximal de 14 jours et écritures regroupées à 200 ms. Le garde traite un `404` de projet, l’absence du projet dans la liste relue et un `404` des familles d’audience. Il rafraîchit aussi ces familles au premier rôle hors équipe observé ou lors d’un changement vers un tel rôle. L’instantané sert aussi à conserver des mutations suspendues. [Persistance](../../../../apps/web/src/lib/query-persister.ts) · [Garde de portée](../../../../apps/web/src/lib/project-cache-guard.ts) |
| **Hors ligne · Atelier** | `modelCache` tient le dernier modèle typé reçu par `projectId`, avec `revision`, `nativeId` et date de lecture. Le périmètre du compte est appliqué par les gardes et l’oubli de session. La file `lots` porte le projet et l’identifiant de demande. Son champ `userId` sert au filtre du compte connu. | `clearModelCache` vide le modèle de lecture. `oublierProjet` et `oublierTout` ont leurs portées propres et incluent les écritures locales concernées. La file en attente est distincte des modèles de lecture. [Stockage local](../../../../apps/web/src/lib/local-store.ts) · [Client Atelier](../../../../apps/web/src/modules/atelier/bus/atelier-client.ts) |
| **Hors ligne · Studio** | `studioContextes` conserve des contextes de lecture et `studioBrouillons` des brouillons et commandes. La clé combine utilisateur, projet, étude et variante. Le lecteur de chacune des tables vérifie `userId`. Le jeton `stamp` protège les écritures concurrentes. | En cas de quota à l’écriture, le Studio évince les contextes relisibles du compte, sauf celui de la variante ouverte, puis réessaie une fois. Le parcours d’éviction conserve les brouillons. Une file incompatible est conservée pour examen ou export. Les opérations d’oubli de projet ou de session sont distinctes. [Stockage Studio](../../../../apps/web/src/modules/studio/hors-ligne/stockage.ts) · [Éviction](../../../../apps/web/src/modules/studio/hors-ligne/quota.ts) · [Schéma local](../../../../apps/web/src/lib/local-store.ts) |
| **Hors ligne · Quarantaine Dexie** | Anciennes lignes de lots ou brouillons isolées par les montées de version, destinées à l’examen et à l’export. | L’élagage existant de 30 jours concerne la seule table `quarantaine`. Les commandes qu’elle contient ne sont pas rejouées. [Migration et élagage](../../../../apps/web/src/lib/local-store.ts) |
| **Hors ligne · Cache Storage du service worker** | Coquille, profil et modules par identifiant de build. Les assets empreints et les fichiers admis de la liste du build sont les entrées éligibles. Les réponses API restent hors de ce cache. | À l’activation, la purge suit les builds. Le build précédent peut être gardé pour les pages encore ouvertes. La disponibilité hors connexion du moteur se vérifie à partir des fichiers du build. [Service worker](../../../../apps/web/public/sw.js) · [Inventaire hors connexion Studio](../../../../apps/web/src/modules/studio/chargement/hors-connexion-studio.ts) |

### Serveur terrain et stockage objet

| Mécanisme | Source, identité et accès | Invalidation ou conservation en place |
| --- | --- | --- |
| **Session · Lectures et rendus terrain** | `services.ts` conserve en mémoire les ouvertures COG, les tuiles décodées, les plages de légende et les rendus. Les clés varient selon l’étage du calcul. Les routes relisent la version servie et les droits d’usage avant de demander les tuiles. | `invaliderCaches` vide plages, rendus, décodage et lectures ouvertes distantes lors des changements de publication prévus par le service. Les réponses tuiles PNG réussies ont aussi un cache HTTP privé (`max-age=3600`, `Vary: Cookie`). [Services](../../../../apps/api/src/lib/geodata/terrain/services.ts) · [Routes et en-têtes](../../../../apps/api/src/routes/geodata/terrain.ts) |
| **Durable · Blocs du cache distant** | Le service interne `terrain-distant` conserve les blocs dans `cache-distant/` du volume terrain, par clé de fiche et empreinte d’adresse, puis rang du bloc. `meta.json` épingle l’URL, l’ETag, la date et la taille. L’API épingle aussi en PostgreSQL par version et URL et refuse une source modifiée. Les accès réseau sont issus des fiches admises et les réponses du service interne sont privées. | L’éviction privilégie les blocs expirés quand la durée est configurée, puis le moins récemment utilisé. Les blocs des lectures actives sont protégés pendant l’éviction. La reconstitution du cache relève de B6d. [Service distant](../../../../apps/api/src/lib/geodata/terrain/distant.ts) · [Épinglage de l’API](../../../../apps/api/src/lib/geodata/terrain/fond-mondial.ts) |
| **Durable · Originaux et dérivés terrain** | Originaux sous `originaux/<empreinte>`. Les dérivés sont produits sous `derives/<version>` et rattachés à la version PostgreSQL avec nature, taille et empreinte. Les services ouvrent les COG sur le volume. Les droits relèvent de la version source et de l’usage. | La conservation suit les versions et leurs références. La suppression d’un export n’est pas une règle d’expiration des dérivés de la source. [Volume](../../../../apps/api/src/lib/geodata/terrain/stockage.ts) · [Traitement](../../../../apps/api/src/lib/geodata/terrain/traitement.ts) · [Fiche B6e](B6E-ARTEFACTS-OBJET.md) |
| **Durable · Exports terrain** | PostgreSQL conserve demandeur, source, état, taille, empreinte et échéance. La fabrication se fait sous `exports/<id>/<tentative>`. Le jeton du bail protège la publication. Le téléchargement exige le demandeur, l’état prêt, une échéance valide et les droits `export` et `telechargement` de la source. | `expirerExports` marque l’état en base avant retrait du volume. `reconcilierExports` préserve les prêts et baux actifs et ne retire que les tentatives révolues sous la génération figée. La restauration de l’export relève de B6d. [Export et réconciliation](../../../../apps/api/src/lib/geodata/terrain/exports.ts) · [Route de restitution](../../../../apps/api/src/routes/geodata/terrain.ts) |
| **Durable · Fichiers du pilote S3** | Pour les espaces déclarés par le pilote, la clé physique combine espace et empreinte du contenu. PostgreSQL conserve la référence, la taille et l’empreinte. Les exports et dérivés terrain restent sur `StockageTerrain` avec `FADI_STOCKAGE=s3`. | Les règles du compartiment et la restauration PostgreSQL/S3 relèvent de leur qualification. Les options éventuelles par famille sont dans B6e. [Pilote objet](../../../../apps/api/src/lib/stockage-objet/index.ts) · [Protection des objets](../../../sauvegarde-pitr.md#6-fichiers-dans-le-stockage-objet-bd-91-d-bd-8) · [Fiche B6e](B6E-ARTEFACTS-OBJET.md) |

**TER-D22.** Le journal terrain entérine le quota de 10 Go par défaut pour `cache-distant/`, à l’intérieur du quota du volume terrain de 30 Go en préproduction. `QUOTA_CACHE_DEFAUT` vaut 10 Go décimaux. Le service borne le quota effectif par la place restante du volume après les autres fichiers. Le réglage du service est `GEODATA_TERRAIN_CACHE_QUOTA_GO`. Le réglage réellement déployé et les performances de restauration restent non évalués ici. [Décisions TER-D22 à TER-D28](../../geodata/terrain/DECISIONS.md#décisions-de-ter-09-fond-mondial-à-la-demande-soumises-le-3-novembre-2026-acceptées-le-4-novembre-2026) · [Défaut et éviction](../../../../apps/api/src/lib/geodata/terrain/distant.ts) · [Configuration du service](../../../../apps/api/src/db/geodata-terrain.ts)

## Taux de réutilisation et coût des invalidations (25 décembre 2026)

Mesure locale, non qualifiante : conteneur de 4 processeurs, Node 22, code de `a0ea9bf72`. Les taux dépendent des gestes ;
ils valent pour ceux qui sont décrits ici, pas pour l'usage réel de l'application, qui n'est pas relevé.

**Projections 3D de Studio.** Exemple P.118, six niveaux, 128 à 333 objets par niveau. Chaque geste part du même document ;
le maillage obtenu par le cache est comparé au maillage complet, et il est identique dans les 301 essais.

| Geste | Essais | Morceaux repris, médiane [minimum] | Avec le cache, médiane / p95 | Tout refaire, médiane / p95 |
| --- | ---: | ---: | ---: | ---: |
| Changer la hauteur d'un mur | 148 | 99,3 % [95,1 %] | 2,2 / 3,2 ms | 10,1 / 14,6 ms |
| Changer la hauteur d'une baie | 135 | 99,2 % [98,4 %] | 2,2 / 3,9 ms | 10,1 / 14,1 ms |
| Renommer un calque | 18 | 0 % | 10,4 / 14,6 ms | 10,6 / 16,4 ms |

Un calque modifié, même seulement renommé, fait tout refaire : c'est la règle de `projectionsAInvalider`. Son coût reste
sous 17 ms sur cet exemple ; elle n'est pas changée.

**Tuiles terrain du serveur (`cacheTuiles`).** 60 tuiles d'altitude au zoom 13, dalles synthétiques des essais, blocs déjà sur
le disque sauf au premier passage.

| Passage | Médiane / p95 par tuile |
| --- | ---: |
| Première lecture | 25,4 / 30,1 ms |
| Tuiles déjà rendues | moins de 0,01 ms |
| Après une publication (caches vidés, blocs gardés sur le disque) | 16,8 / 29,9 ms |

Une publication vide les tuiles de toutes les versions. Revoir une carte de 60 tuiles coûte alors environ une seconde de
calcul au serveur, une seule fois. Non évalué : la part de tuiles réutilisées en usage réel, une source réelle et le serveur
de préproduction.
