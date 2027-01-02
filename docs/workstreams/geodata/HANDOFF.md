# GeoData — Reprise de session

Mis à jour : 2027-01-02 (UTC).
Groupe C (22.12, heure suisse 20:25) : zones OpenStreetMap lues par la Planche et adresse sur la carte, sur main `d9a40c72` ; CI de la PR du groupe C seule preuve, DB-3 en CI.
État relevé après la fusion de la PR #339.
Le relevé SRC-7 complète l’état de reprise après la fusion de la PR #339.

## Recettes qui fournissent leur page : aucune application derrière (02.01.2027)

- **Implémenté, non fusionné** : dix-neuf recettes lancent leur serveur Vite avec `appType: "custom"`, comme `gde-reperes-3d`. Une demande qui
  échappe à l'interception reçoit un refus au lieu de la page de Fadi, qui faisait refaire les modules de Vite en pleine recette.

## Calcul abandonné : rien n'est plus envoyé après le départ (02.01.2027)

- **Implémenté, non fusionné** : quand le navigateur s'en va entre deux requêtes d'un calcul borné, l'annulation en base restait sans effet et le
  calcul continuait, au plus jusqu'à son délai de 10 s, compte occupé. La requête suivante n'est plus envoyée (`calcul-borne.ts`).
- **Vérifié** : essai `calcul-borne` et scénario sur PostgreSQL (`geodata-producteurs-bati`), rouges avant le correctif ; le scénario est à jouer
  sous DB-3 par la CI. Rien n'était enregistré à tort.

## Collections, emprises et saisies gardées (1.01.2027)

Migrations 0179, 0180, 0185 et 0186 ; 0200 valide les règles posées par 0179 et 0180, 0201 pose leurs index.
**Prochaine action** : CI (DB-3 comprises), puis fusion. Ne pas poser 0179, 0185 et 0186 une seconde fois depuis une autre pile.

## Groupe 6 · Reprise des lectures (26.12.2026)

Vérifier les deux ordres de rejet et de reconnexion dans `ContexteOsm.test.ts`, puis la fin des trois reprises
et le changement de bloc. La garde est dans `contexte-osm-ops.ts` et le signal réseau dans `PageGeoData.tsx`.
Rejouer sur base jetable en CI `geodata-pannes`, `geodata-colorgram-couches-3d` et `geodata-source-diagramme-3d`.
Les trois recettes sont exclues de la préproduction. La carte native se lance localement via
`apps/web/e2e/geodata-colorgram-carte-native.mjs` avec Chromium et Vite.

## Point de reprise

- **Deuxième tête réunie (26 décembre 2026, 00:10 heure suisse)**, posée sur la première `1a7dcd3bb` : relief et fond clair en 3D, repères du
  diagramme, plein et vide et morphologie, occupation du sol, synthèse d'une zone, Colorgram en 3D avec eau et végétation, Profil et
  Coupe de Source, matrice ArchiMap. Migrations 0178, 0182, 0184 et 0188. **Prochaine action** : CI (DB-3 comprises), relecture de l'écart, fusion.

- **E58, registre des sources (25 décembre 2026)** : 48 références sans page de licence reprises (19 licences lues, 18 pages sans
  condition publiée, 11 pages illisibles), millésime cité pour 35 références, « non évalué » ou « non affiché » ailleurs.
  Aucune autorisation d'exploitation, aucun verdict V01 changé. [Détail](source-universelle/E58/QUALIFICATION.md).

- SRC-4e : contrat surfacique du mode 3D de Source, spécification v1.0 (`source-v4/SRC-4E-SPECIFICATION.md`) ; E1 et E2 levés le 25.12.2026, E3 (témoin réel admis) ouvert, voir `source-v4/SRC-4E-BLOCAGE.md`.
- Chantier : geodata. Délégation totale (ADR-GEODATA-02).
- Issue : https://github.com/RachEma-ux/Fadi/issues/299.
- Code fusionné dans `main` par la PR #301 (`1d92920`) ; aucune branche de réalisation ouverte.

## Dernier état vérifié

GeoData V1 implémenté : paquet `packages/geodata-model`, schéma `geodata_*` (`apps/api/src/db/init.sql`), API `apps/api/src/routes/geodata/`, page `apps/web/src/modules/geodata/`, CLI `geodata:import-reference` et `geodata:role`, recette `apps/web/e2e/geodata.mjs` (CI, tranche `complements`). Preuves dans `STATUS.md` et `VERIFICATION.md`.

## Dernier checkpoint

- **Garde-fous de la base et des limites, E35 (25 décembre 2026)** : posé sur `058b0a3cc`. Migration 0189, à appliquer
  après l'effacement des projets d'essai du 26 décembre. Prochaine action : relecture.
- **Premiers champs réels, E57 (25 décembre 2026)** : pluie annuelle 2024, pluie de chaque mois de 2025, vent moyen à
  100 m, lus depuis la version publiée de leur source. Aucune migration. Attention : l'API importe seule les fiches livrées,
  la fusion charge donc les données. Méthode : `source-universelle/SU-6/CHAMPS-DEPUIS-VERSION.md`. Prochaine action :
  relecture.

- **Relief publié et catalogue vérifié, E70 ; connecteurs vérifiés sur demande, GWS-510 (26 décembre 2026)** : lots de la
  troisième PR groupée #964 (branche `claude/project-thread-1sgn9b-groupe-b3t`, empilée sur #963). E70 : producteur de
  relief et services de terrain (`apps/api/src/lib/geodata/producteurs/relief.ts`, `terrain/services.ts`) ; GWS-308,
  recette des huit territoires `apps/web/e2e/geodata-territoires.mjs` (compte rendu `E70-TERRITOIRES.md`), hors CI car la
  base de CI n'a ni fiches ni découpage : terrain haute résolution et repli mondial restent à jouer sur une base peuplée. GWS-510 : `scripts/geodata/essayer-connecteur.mjs` et `essayer-registre.mjs`, mode d'emploi
  `docs/geodata/ESSAIS-CONNECTEURS.md`. Tests API à base de données en CI seulement. Prochaine action : CI verte de #964,
  fusion après #963.
- **Vue 3D du diagramme et ligne d'horizon, GEO-082, GEO-099, GEO-100, GEO-110 (25 décembre 2026)** : la vue enregistrée vit dans
  `presentation.vue` (facultative, `vue-diagramme.ts`), aucune migration. Elle est mise de côté avec le récit quand la preuve
  est à refaire. Prochaine action : relecture, puis PR après la réunion GeoData.


- **Collections, précision de position, téléphone (25 décembre 2026)** : posé sur le découpage d'une zone. Aucune migration,
  serveur inchangé. Dossier d'une collection (GWS-481, `COLLECTIONS.md`) ; précision de position lue dans les propriétés
  `precision_position` et `precision_position_m`, sinon « Non évaluée » (GWS-480) ; provenance complète des unités, des prix et
  du relief dans la référence du site (GWS-475), lue par Studio 05 seule ou avec le bloc K1 (GWS-324) ; au téléphone, feuille
  glissante de la fiche (GWS-477), légendes repliées (GWS-472) et commandes du globe à côté des barres (X-223) ; ordre au
  clavier (GWS-474) ; essai de l'avis de version antérieure des limites (GWS-038). Recette `geodata-collection-telephone`
  (base jetable). Reste : partage d'une collection avec un autre compte. Prochaine action : relecture.

- **Découpage d'une zone depuis Études, STU-012 (25 décembre 2026)** : posé sur `-droit-calcul`. Aucune migration, serveur
  inchangé. Zone par coordonnées en rectangle, cercle ou polygone ; « Découper » (Alt+Y) appelle `POST /decoupages` et donne
  surfaces, longueurs et part couverte. La vue 3D d'une zone en cercle prend l'écart déclaré du cercle. Recette
  `geodata-decoupage-ecran` (base jetable). Prochaine action : relecture.

- **Fond mondial (25 décembre 2026)** : GWS-449, 448, 421, 450 et 517, posés sur le relief relié. Aucune migration. Serveur
  `terrain/fond-mondial.ts`, `terrain/exports.ts`, `terrain/comparaison.ts`, `terrain/distant.ts` ; écran
  `panneaux/ComparaisonTerrain.tsx` ; recette `geodata-terrain` ; garde de préproduction étendue à deux variables. Prochaine
  action : relecture, puis installation du script `fadi-preprod` avant de poser la variable de lecture sans copie.

- **Relief relié à une donnée, 3D et Profil de Source (25 décembre 2026)** : posé sur `-droit-calcul`. Migration 0184. Modèle
  `terrain/surface.ts` et `terrain/contexte-surface.ts` ; API `versions-reliefs.ts`, `terrain/surface.ts`, `contexte-relief.ts` ;
  écran `panneaux/ReliefRelie.tsx`, `panneaux/source/` (`ModeTroisD`, `VueRelief3D`, `ModeProfil`, `ContexteTroisD`) ; recette
  `geodata-source-relief`. Prochaine action : relecture.
- **Occupation du sol à 10 m autour d'une zone (25 décembre 2026)** : posée sur E17 (`claude/project-thread-y76nij-e17`).
  Aucune migration, aucun service nouveau. `geodata-model/src/occupation-distante.ts` (source fermée, fenêtre),
  `lib/geodata/occupation-distante.ts` (lecture), `producteurs/territoire.ts` (choix de la grille). Aucun geste à la
  mise en ligne : tant que `terrain-distant` tourne sur une version antérieure, il refuse cette source et la grille publiée
  sert, avec son pas et son édition ; de même s'il est arrêté. La fiche écrit alors que la lecture à 10 m est indisponible ; relancé (`--arreter` puis `--demarrer`), la lecture à 10 m s'ouvre d'elle-même. Prochaine action : relecture.

- **Droit « calcul » sur la valeur d'une grille, GWS-439 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-droit-calcul`,
  posée sur `-export-terrain`. Aucune migration. Prochaine action : relecture.

- **Exporter ce terrain, GWS-409 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-export-terrain`, posée sur
  `-surface-dalles`. Aucune migration. Budget et motifs partagés dans `geodata-model` (`terrain/export.ts`), route
  `GET /terrain/exports`, section pliée du volet Terrain, recette `geodata-terrain`. Prochaine action : relecture.

- **Jeu de contexte borné par une zone, GEO-479 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-jeu-zone`,
  posée sur `-credit-reunion`. Migration 0164 (contour copié et référence de la zone). Essais du modèle, des routes et des
  écrans, recette `geodata-jeux-contexte`. Prochaine action : relecture, PR après `-credit-reunion`.

- **Zone par forme, place d'un site et relief en strates, E65 (25 décembre 2026)** : migrations 0193 et 0195, route
  `GET /geodata/api/sites-zones`, `packages/geodata-model/src/forme-zone.ts`, `packages/sandbox-planche-model/src/strates-relief.ts`
  et `decoupe-strates.ts`. À la repose, 0193 ajoute la contrainte sans validation et 0195 la valide. Le cycle et DB-3 restent à jouer sur la nouvelle tête.
  À la réunion d'E65 et E60, jouer les témoins ArchiMap A04 et A05 sur le nouveau contrat.

- **Crédit entier d'un relief ancien, X-377 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-credit-reunion`, qui
  réunit `-comparaison` et `-suite-3`. Un relief posé avant son crédit entier invite à le recharger.

- **Comparaison MNT et MNS, GEO-245 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-comparaison`, posée sur
  `-fabrication`. Section pliée du volet Terrain : hauteur au-dessus du sol au point, dans la vue et en couche, au pas le
  plus grossier des deux jeux. Prochaine action : relecture, PR après `-fabrication`.

- **Orientation du terrain, GEO-242 (25 décembre 2026)** : branche `claude/project-thread-mubwy4-orientation`, posée sur `-ecrans`. Le volet
  Terrain a une couche de plus : direction de la descente en huit secteurs nommés, depuis le nord géographique, calculée
  sur la grille d'altitude à la lecture (une version déjà publiée l'a sans nouveau traitement, fond mondial compris). Une
  pente nulle n'a pas d'orientation ; le seuil de pente se saisit, il est vide au départ et l'écran le dit. Au point, le
  secteur, l'azimut et la pente accompagnent l'altitude ; près d'un bord ou d'un trou, l'orientation est « non évaluée ».
  Prochaine action : relecture, PR après `-ecrans`, puis comparaison MNT et MNS (GEO-245, maquette visée).

- **Écrans GeoData (25 décembre 2026)** : branche `claude/project-thread-mubwy4-ecrans`, posée sur `-defauts`. L'altitude
  d'un emplacement peut porter sa source et son statut (déclarée ou estimée), deux informations facultatives : un
  emplacement ancien reste « non précisé », une altitude effacée les emporte, un nord
  laissé vide est « non précisé » (migration 0157). Rechercher des coordonnées
  cadre la carte au zoom 17 ; les repères de pli sont des icônes ; une couche visible en contours seuls le dit.
  Prochaine action : relecture, PR après `-defauts`, puis porter source et statut jusqu'à la Planche.

- **Défauts des diagrammes et des listes (25 décembre 2026)** : branche `claude/project-thread-mubwy4-defauts`, posée sur
  `-garde` (96eae096a). Un diagramme d'une autre zone que celle de l'étude est refusé au gel et à la relecture ; au-delà
  de 500 zones, la réponse et les écrans le disent ; un objet à segment de plus de 10° hors de la fenêtre de découpage
  est compté et annoncé ; un artefact vide est refusé comme preuve incohérente. Prochaine action : relecture, puis PR
  après `-garde`.

- **Administration GeoData et qualité (25 décembre 2026)** : même branche `-garde`, réunie à `-suite-2` et à
  l'administration B7 (versions, rôles, sources, dernier administrateur). Un seul écran « Publication des versions », qualité déclarée dans la fiche de donnée, registre de prix d'essai, avertissement d'échéance, un seul volet avec
  le Colorgram. Prochaine action : relecture de l'écart, puis PR après `-suite-2`. Aucune PR séparée pour B7.

- **Crédit du relief et éléments non proposés (25 décembre 2026)** : branche `claude/project-thread-mubwy4-suite-3`, posée
  sur `claude/project-thread-mubwy4-suite-2`. Première relecture favorable sous un point (visionneuse), corrigé ensuite.
  Prochaine action : relecture de l'écart depuis 5003929c6, puis PR après la suite.

- **« Que sait-on d'ici ? » et suite (22 décembre 2026)** : branche `claude/project-thread-mubwy4-suite-2`, posée sur
  `claude/project-thread-mubwy4-suite` (34461073) : sections pliées, relief absent expliqué, environnement et population du
  lieu, raisons d'échec d'un plan, soleil commun, essais T02 et T08 des diagrammes. Écart relu favorablement le
  25 décembre (tête d49724352), rubriques isolées ensuite. Prochaine action : PR après la première ; la branche `-garde` se pose ensuite sur celle-ci.

- **GDE-L06 (22 décembre 2026)** : préparation de la vue 3D depuis l'écran, carte neuve à chaque préparation, carte d'une
  publication figée, enregistrement repris sans doublon après une réponse perdue. Prochaine action : contre-relecture de
  l'écart depuis eaaae595, puis PR par le fil d'intégration.

- **Garde des sources (22 décembre 2026)** : branche `claude/project-thread-mubwy4-garde`, posée sur la suite GeoData. Une
  coordonnée vide est refusée en 400 ; la revue des droits d'une source de prix (`SOURCE_PRIX_SERVIE`, `acces.ts`) vaut
  pour la carte, le catalogue, les agrégats, les cellules, la comparaison et les exports. Échéance actuelle du registre :
  31 janvier 2027 ; elle ne se repousse qu'après relecture des conditions publiées. Suites DB-3 en CI seulement.
- **Stock GeoData, GDE-L06 et unités du site (22 décembre 2026)** : branche `claude/project-thread-mubwy4-suite`, posée sur
  le groupe C (#919) ; mentions des licences du relief dans la même PR. La couverture d'une analyse est dans la branche `claude/project-thread-mubwy4-couverture`, petite PR à part, puis « Que sait-on d'ici ? » en sections pliées, soleil
  commun, raison d'échec d'un plan d'acquisition ; puis l'écran de publication avec emprise couverte (maquette visée).

- **Fabrication depuis le relief et les couches, G21-a et G21-b (25 décembre 2026)** : impression 3D du relief et découpe
  laser des contours, calculées dans la Planche depuis le contexte de terrain ; GeoData n'en montre qu'un lien. Lots relus
  le 22 décembre, reposés sur la garde et l'orientation du terrain. Prochaine action : recettes `planche-impression-relief`
  et `planche-decoupe-laser` en CI, relecture de l'écart de report.

- **Reprise du stock G14, V03, G22, K1-R, V02 (22 décembre 2026)** : lots codés les 20 et 21 décembre, restés hors de
  main, reposés un à un sur la branche `claude/project-thread-mubwy4` ; V02 est posé sur la PR 915 (position et membres),
  migration 0140. Abandonnés : G11 (Studio 05 calcule déjà course, ombres et durée), migrations 0107 et 0108 (remplacées par 0116). Prochaine action : relecture, puis PR par le fil
  d'intégration. Détail de V02 : [V02-CHAINE-SITE](V02-CHAINE-SITE.md).

- **Colorgram en CI (25 décembre 2026)** : recette native dans la tranche `geodata` (`apps/web/e2e/colorgram/`). Prochaine
  action : lire son premier passage en CI.

- **Acquisitions (25 décembre 2026)** : travailleur commandé par `fadi-preprod terrain acquisitions` et fiches de connecteur
  raccordées. Prochaine action : après fusion, installer le script à jour sur le serveur, puis lancer le travailleur
  (administrateur) ; qualifier une première fiche portant un connecteur. [Guide](../../geodata/README.md)

- **T12 (22 décembre 2026)** : jeux de contexte (Mettre à disposition, gabarits, Studio 05, Planche C3 mode « Jeu de
  contexte ») ; captures visées par le coordinateur (`analyses/t12-voirie/captures-22-12-r1/`), relecture E-27 favorable.
  Recettes : `geodata-jeux-contexte.mjs` (parcours complet) et `planche-contexte-jeu.mjs` (C3, FR 1 280 / EN 390).
  Backlog issu du visa : garder le nom d'une couche avec le jeu (aujourd'hui « Couche retirée du catalogue ») ; Studio 05,
  « Brouillon de session · r1 » affiché après la réouverture d'une étude enregistrée. Prochaine action : PR T12 à son tour.

- **GEO-OSM (22 décembre 2026)** : contexte OpenStreetMap lu à l'emprise par mailles fixes, empilé sur F09.9 (#895).
  Prochaine action : revue E-27, PR après fusion de #895, puis réglage du fournisseur en préproduction sur accord du
  coordinateur. [GEO-OSM](GEO-OSM.md)

- **F09.9 (21 décembre 2026)** : route `objets-emprise` (`apps/api/src/routes/geodata/objets-emprise.ts`) servie
  à la Planche pour poser la voirie et le bâti (couche qualifiée, propriétés exposées) autour de l'emplacement,
  empilée sur GL-OSM-R2. Prochaine action : jouer le
  scénario « F09.9 » de `geodata-diagrammes.scenarios.ts` sur base jetable (DB-3) avant fusion. [Écarts](../../planche/reference/ecarts-fadi-contexte-emplacement.md)

- **GL-OSM P.118 (lot, R et R2), livré ici (21 décembre 2026)** : connecteur de voirie OpenStreetMap autour de P.118
  (`scripts/geodata/preparer_osm_contexte.py`), manifeste de provenance `/2` attesté et contrôle de complétude des
  pièces archivées, commun à la CLI et à l'API. Pour préparer une édition, conserver ensemble le manifeste, les sommes
  du fournisseur et les originaux qu'il référence, puis suivre le guide. Une publication refusée laisse la version en
  préparation : examiner le motif, vérifier l'inventaire et les octets archivés avant de relancer. La voirie seule est
  préparée : le bâti est déclaré (absent de la source sur l'emprise, ou présent hors du périmètre du lot) sans couche ;
  Overture reste non joué. [Guide](OSM-P118-CONTEXTE.md), mandats
  [R](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7898853551) et
  [R2](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7900312236).

- **Mission Design Source V4.2, SRC-6b (20 décembre 2026)** : cahier [`source-v4/ESSAIS.md`](source-v4/ESSAIS.md)
  relu sur `465f026c`, sans base ni banc. Seuls Carte et Tableau sont exerçables ; Diagramme, Série temporelle, Profil
  et 3D sont désactivés avec un motif fixe que le cahier recopie. Le scénario 10.2 attend `indisponible` pour le point
  HCP sur une édition publiée après SRC-6c. Garde `scripts/validation/src-6b-essais.test.mjs` dans `test:scripts` :
  quatre scénarios, rubriques obligatoires, verdicts en liste fermée, « non joué » sans preuve datée, liens existants,
  motifs et mappage HCP alignés sur le code. Backlog SRC-6b.2 à .5 toujours bloqué (banc autorisé, porte Q). Prochaine
  action : désigner et autoriser le banc, puis jouer les scénarios.

- **G25 (20 décembre 2026)** : branche locale `claude/project-thread-g25` sur `465f026c`, livrée en patch. Enveloppe de
  site G25 renommée `geodata.enveloppe-site/1` (`contrats.ts`) ; `geodata.reference-site/2` reste à Studio 05
  (`reference-etude.ts`, constante `FORMAT_REFERENCE_SITE_ETUDE`) ; `FORMAT_PLAN_ZONE` centralisé. Garde
  `packages/geodata-model/src/formats-contrats.test.ts`. Prochaine action : aligner K1 (fiche `K1-CLOTURE.md`, branche de
  regroupement) à l'intégration ; producteur serveur de l'enveloppe hors lot. [Fiche](G25-CONTRAT-SITE.md)
- **SRC-7-R2 (20 décembre 2026).** Appliquer le renvoi sur `e897ba23` et reprendre la recette testée sur `3afd8128`. Déclarer `SRC7_SHA_4C` quand SRC-4c est intégré à la cible de recette. Le workflow partagé reste au créneau d’intégration. [Renvoi](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7896432969) · [Contre-épreuves SRC-7-R2](source-v4/RECETTE.md#src-7-r2--description-accessible-et-cible-native-déclarée)

- **SRC-7-R (20 décembre 2026).** Reprendre le correctif de recette sur `6eeed7f4`, code contrôlé `3f07d4fa`. Les deux parcours intacts et quatre rejets ciblés sont consignés dans le relevé. La coordination et les prochaines attestations restent dans #847. [Renvoi](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895763577) · [Contre-épreuves](source-v4/RECETTE.md#src-7-r--contre-épreuves-des-quatre-défauts-signalés)

- **Design Source V4.2, SRC-7 (20 décembre 2026).** Reprendre dans [l’issue de coordination #847](https://github.com/RachEma-ux/Fadi/issues/847) à partir du visa et du [relevé de recette](source-v4/RECETTE.md). Branche locale `claude/project-thread-38ykf3-src-7`, base `cc22d74c`, cycle sur `91f9b22d`. La contre-revue E vise l’arbre composé sur `465f026c`, selon le [mandat du coordinateur](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895077466). L’intégration décide du créneau et reprend les quatre fragments dans l’ordre. Conserver les preuves historiques à leur SHA. Pour les portes encore ouvertes, rejouer le job `complements` sur le SHA intégré, les quatre consommateurs sur leurs bancs, et les essais SRC-6b après qualification. Si SRC-4c est intégré, relever son SHA et rejouer ses modes sur cette cible.

- **Mission Design Source V4.2, SRC-5b (20 décembre 2026)** : raccord du socle PR-S5. Routes `GET/PUT
  /geodata/api/source/retenues` montées (révision attendue, 409 si périmée, 422 pour une nouvelle référence non
  retenable), chaque référence réévaluée à la lecture (consultable, instruction, indisponible, obsolète, révoquée, sans
  substitution de version). Bloc 3 raccordé (« Retenir » depuis les résultats, la fiche fournisseur, le registre et les
  couches publiées ; retrait ; retour à la fiche), bloc 4 aux six modes (Carte sur la composition de rendu seulement,
  Tableau natif ; Diagramme, Série temporelle, Profil / Coupe et 3D motivés). SRC-5 (raccord SU-5) : la fiche retrouvée
  depuis une retenue ouvre les plans SU-5 existants ; aucun geste de sélection ne publie ni n'acquiert. Revue
  complémentaire de Codex C (#825 7882248767) reprise, sauf la révision de zone du Tableau : aucune zone n'est passée
  au Tableau de Source dans ce lot (filtre de zone non activé), à traiter avec son activation. Recette
  `geodata-source-retenues.mjs` en CI (tranche complements) et dans E2E_DEFAUT. Prochaine action : CI verte et fusion.

- **Mission Design Source V4.2, PR-S5 (20 décembre 2026)** : socle de SRC-4a (bloc et stockage des données retenues,
  migration `0064_geodata_source_retenues.sql`), SRC-4b (présentation Carte et Tableau, composants) et SRC-5 (cadrage du
  raccord SU-5), avec les motifs sur mobile et les blocs traduits de la contre-revue, Codex D, PR #828 fusionnée
  (e973e427) comme jalon préparatoire. Le parcours est livré par SRC-5b.

- **Mission Design Source V4.2, PR-S3 (19 décembre 2026)** : bloc 2 « Qualification » (SRC-2a à 2c, Codex C) sur
  PR-S2 ; recette `geodata-source-qualification.mjs` en CI. Audit de périmètre SRC-0a versé dans
  [`source-v4/AUDIT.md`](source-v4/AUDIT.md) ; ses arbitrages (réglages Fournisseurs de #799, retrait des commandes
  parallèles, persistance SRC-4a) attendent le coordinateur. PR-S4 (niveau Bloc) fusionnée le 20.12 (#826).

- **Source #687, PR #790, branche `feat/687-geodata-source` (9 décembre 2026)** : reprise du guide au SHA `cc7553a3`.
  Quatre vues, globe MapLibre alimenté par le découpage autorisé, guide FR/EN, lecture des regroupements importés
  et liens de la matrice aux fiches avec conservation des filtres. Catalogue de 13
  fournisseurs et préférences révisées par espace. Les offres livrées restent documentaires. La porte SU-5 des futurs
  rattachements explicites exige préférence, couverture locale vérifiée et contrôles habituels à la préparation, à
  l’autorisation, au lancement et dans le travailleur. Voir `STATUS.md`.
- Prochaines preuves Source : revue coordonnée par Claude, CI du SHA courant, contrôle de la version déployée et
  L8-A/L8-B. `/version` en préproduction retourne HTTP 401. La maquette jointe a l’empreinte validée.
  Le [relevé des dix planches](../../geodata/RECETTE-SOURCE-790.md) indique les écarts constatés et la portée des preuves locales.

- V01 (20 décembre 2026) : matrice de clôture `V01-MATRICE-CLOTURE.tsv` et note `V01-CLOTURE.md` sur `cc22d74c`.
  5 exigences recettées, 135 blocages qualifiés, parité ArchiMap non évaluée. Prochaine action : rejouer V01 après
  G11, G14, G18, G21, G22, les recettes Chromium et sur base de la tête intégrée, et l'inventaire ArchiMap légitime.
- Lots G00+G01 (audit de périmètre, matrice de conformité), G05+G07 (couches filtrées par rangement, saisie de repère
  sans conversion inventée, tampon ponctuel indicatif) et G09 (topographie 2D : version publiée, unité verticale, preuve
  de couverture, contrôle du profil) livrés par Dot (#692, 6 décembre 2026), intégrés sur
  `claude/project-thread-38ykf3-geodata` : typecheck, tests GeoData et recettes `geodata.mjs`, `geodata-terrain.mjs`
  verts en local. Prochaine action : PR au signal de la veille, CI verte, fusion par la file.
- Colonne d'outils à plat (28 novembre 2026, choix du maître d'ouvrage sur maquette v2) : PR #548, branche
  `geodata/colonne-complete` ; D3 et D4 du lot P5 annulées, globe « Plan / satellite » retiré de la mini-barre (Plan et
  Satellite dans « Fond de carte », Alt+S inchangé). Prochaine action : CI verte, fusion par la file, aucune étape manuelle.
- Améliorations selon l'équipe A (Multi-Arena du 27 novembre 2026, feuille de route en 14 PR) : **P1 carte d'arrivée** fusionnée
  (PR #472), **P2 carte robuste** (PR #482), **jalon C P3-P5
  commandes** (PR #487), **jalon D P6-P7 clavier** (PR #491),
  **jalon E P8-P10 légende** (PR #494),
  **jalon F P11-P14 site** sur `claude/project-thread-q30312` (compte rendu `AMELIORATIONS-EQUIPE-A.md`, décisions
  D1 et D2 prises selon la recommandation). Le maître d'ouvrage a délégué la fusion de chaque jalon CI verte et captures
  jointes (27 novembre 2026). Après fusion du jalon F, la feuille de route est livrée ;
  restent au maître d'ouvrage : légende du téléphone repliée ou non, rasters I3 / I6 dans la lecture de site, acceptation.
- Terrain TER-09 (fond mondial à la demande, Issue #381) : **fusionné** (PR #391, `dce8066`, 4 novembre 2026), aucun
  déploiement. Décisions TER-D22 à TER-D28 **acceptées** le 4 novembre 2026 (recommandations). Prochaine étape, sur le VPS
  par l'administrateur, après déploiement : réinstaller `/usr/local/sbin/fadi-preprod` (SHA-256
  `386dfbb0a2cbe264af2e6daf11624137c7c28a96b92aef68170e8113bff18b19`), `sudo fadi-preprod terrain distant --demarrer`,
  `terrain --importer gedtm30-v1-2-mondial`, levée consignée (TER-D28, responsable de publication), poser
  `PREPROD_GEODATA_TERRAIN_DEROGATION_TER_D26=accordee` (TER-D26) puis `fadi-preprod up`, `worker --traiter | --decider |
  --publier` (procédure exacte dans `TER-09.md`) ; puis porte G3 sur un appareil Android réel.
- Terrain TER-05 (Issue #381) : PR sur `feat/381-ter-05-interface` (compte rendu `terrain/TER-05.md`). Dernier lot de la
  portée de la session (TER-02 → TER-05). Après fusion et déploiement : ouvrir GeoData › Terrain (Alt+H) ; rien ne
  s'affiche tant qu'aucune version n'est publiée (Q-TER-02-1 à 3). Restent au maître d'ouvrage : TER-D19, Q-TER-05-1,
  TER-01, TER-06 / TER-07 (porte G2), porte G3 en préproduction, TER-08.
- Préproduction terrain (TER-D7 révisée, 3 novembre 2026) : PR #386 sur `fix/terrain-preprod-garde-commande`, **non
  fusionnée** (fusion seulement sur accord écrit du maître d'ouvrage), aucun déploiement. Constat VPS fait : racine Docker
  `/mnt/data/docker`, 112 Go libres, disque partagé avec la base et les sauvegardes de la production → quota terrain
  **30 Go**. Garde étendue au profil `terrain` ; `terrain-import` ne se lance plus que par `sudo fadi-preprod terrain …`
  (`--etat` opérateur ; `--telecharger` / `--importer` / `--lever` administrateur). **Prochaine action** après fusion : le
  maître d'ouvrage réinstalle `/usr/local/sbin/fadi-preprod` (sha256 dans la PR), puis lance
  `sudo fadi-preprod terrain --telecharger|--importer` des 4 fiches (`docs/geodata/README.md` § Terrain) — l'ancienne
  procédure `docker compose … run terrain-import` ci-dessous est caduque. Compte rendu : `terrain/TER-02.md` § Correctif.
  La garde refuse tout service hors liste fermée et couvre `terrain-worker` (#387, fusionnée) : `main` fusionné dans la
  branche, conflits résolus, quota du travailleur aligné sur 30 Go, `sudo fadi-preprod terrain worker --essai-gdal |
  --traiter | --controler | --decider` remplace le `docker compose … run terrain-worker` ; points de contrôle dans
  `/opt/fadi-preprod/controles/<nom>.csv` (TER-D20). TER-04 couvert : `worker --publier | --exports | --continu <s> |
  --arreter` (TER-D21). La PR #390 (TER-05) n'ajoute que le scénario `geodata-terrain` à `E2E_DEFAUT` (conflit trivial).
- Terrain TER-04 (Issue #381) : PR sur `feat/381-ter-04-services` (compte rendu `terrain/TER-04.md`). Après fusion et
  déploiement : `GEODATA_TERRAIN_ENABLED` (vrai par défaut), travailleur `--continu` pour les exports ; mesurer les budgets
  en préproduction (porte G3). Les versions réelles restent en quarantaine (Q-TER-02-1 à 3). Lot suivant : TER-05.
- Terrain TER-03 (Issue #381) : PR sur `feat/381-ter-03-traitement-qualite` (compte rendu `terrain/TER-03.md`). Après fusion
  et déploiement : construire et essayer le travailleur (`terrain-worker --essai-gdal`), puis `--traiter` dès qu'une version
  sort de quarantaine (Q-TER-02-1 à 3). Lot suivant : TER-04.
- Terrain TER-02 (Issue #381) : PR #383 sur `feat/381-ter-02-catalogue-import`, fusion accordée par le maître d'ouvrage le
  3 novembre 2026 (après correction des deux remarques de la revue Codex) (compte rendu `terrain/TER-02.md`). Après fusion
  et déploiement : la session VPS constate `/mnt/data` et la racine Docker (TER-D7), puis lance `terrain-import`
  (`docs/geodata/README.md` § Terrain) : `--telecharger` et `--importer` des 4 fiches. Les 4 versions arrivent en
  quarantaine ; levée seulement par un responsable de publication avec source (Q-TER-02-1 à 3). Lot suivant : TER-03.
- Terrain haute résolution (plan v1.0 du 2 novembre 2026, Issue #381) : étape 0 livrée en PR documentaire
  (`docs/workstreams/geodata/terrain/`). TER-D4 décidé (GEDTM30 + GLO-30, `terrain/MODELES-REGIONAUX.md`) ; TER-D16 décidé (catalogue
  multi-résolution, règle de priorité dans `terrain/DECISIONS.md`) ; courbes de niveau intégrées
  (§ 4 bis de l'audit), TER-D17 et TER-D18 soumises. **En attente** des réponses du maître d'ouvrage aux
  décisions bloquantes TER-D1, D3, D5, D7, D9, D10, D12 avant d'engager TER-02 ; constat à faire par la session VPS : racine des données Docker et
  espace réellement libre sur `/mnt/data`. Ensuite TER-02 → TER-05, une PR par lot. Hors portée : TER-01 (contacts,
  achats), TER-06 / TER-07, TER-08.
- Prix immobiliers (GEO-PRIX, D-GD-56 à D-GD-59) : PR #374 (`claude/prix-immobiliers-geodata`), qui remplace la PR #368 ;
  lots P0 à P8 livrés et vérifiés (CI verte sur `1cacb2b`, recette e2e 260/0), **en attente de fusion par le maître
  d'ouvrage** (la fusion n'est pas permise à la session).
  Après fusion par le maître d'ouvrage et déploiement : l'import automatique au démarrage archive et publie la fiche
  `feenway-barometre-casablanca` et charge le registre `prix/prix-sources.json` ; vérifier la quittance
  `GET /version/donnees` puis, en préproduction, la rubrique « Prix immobiliers » du catalogue et la fiche de la commune
  de Casablanca (appartements : 14 000 MAD/m² à la vente, 8 500 MAD/mois à la location ; 25 + 25 quartiers). Sources
  bloquées : envoyer les demandes de l'annexe A de `PRIX-SOURCES.md` (maître d'ouvrage). Prochaine action technique :
  nouvelle édition du baromètre (autres villes) par une nouvelle fiche, jamais un écrasement.
- Niveaux infra-communaux (D-GD-42) : **implémenté** sur `claude/maroc-infra-communal-levels-5abxes` (PR vers `main`,
  après #356). Après fusion et déploiement : lancer **une fois** sur le VPS
  `node apps/api/dist/geodata-reference.js --decoupage MA` (jamais au démarrage ; relancé, il ne fait rien). À arbitrer :
  Casablanca compte 5 niveaux selon le fichier HCP (la demande en comptait 4). Voir `DECOUPAGE-INFRA-COMMUNAL.md`.
- PR #307 fusionnée (outils d'exploitation dans l'image, dossier `RELEASE-V1.md`).
- Préproduction : rôles et geoBoundaries ADM1/ADM2 importés le 25 octobre 2026 ; recette d'usage constatée par le maître
  d'ouvrage (carte, fiche, recherche, enregistrement, export).
- Style « une couleur par entité » (D-GD-11) : PR #314 fusionnée.
- Couches raster (D-GD-13) et 17 rasters de sources d'origine ; communes OSM (1 498) ; sites minéraux USGS (110).
- Catalogue par catégories gérées, barre d'outils verticale flottante (à droite par défaut), bouton « Données », menu ☰ (D-GD-14).
- Population RGPH 2024 du HCP sur 3 niveaux (D-GD-17, lot A, PR #339 fusionnée).
- Lot A2 (D-GD-17 point 5) : 648 indicateurs HCP par niveau (thème, famille, modalité, milieu, sexe) en tableau CSV,
  arrondissements (41/41 contours OSM niveau 10) ; PR en cours sur `ccr-e71fe633-hjxnjf`. Ensuite, un lot à la fois :
  B, E, C, D, F, G (TASKS).
- Import automatique au déploiement (D-GD-23, D-GD-29) : à chaque démarrage, sans réglage ni compte, l'API archive les
  fichiers livrés, importe et publie les fiches nouvelles, applique les retraits et écrit le découpage territorial ;
  quittance serveur : `GET /version/donnees`. Procédure après chaque fusion : suivre la CI de `main` jusqu'au vert
  (relance unique d'un job tué par l'infrastructure), déposer la quittance sur la PR fusionnée.
- Fiche territoriale (lot E, D-GD-22) : ventilations, arrondissements, douars (annexe de la fiche des communes :
  `preparer_hcp.py … --douars <base des douars>`), impression Alt+P.
- Libellés sur la carte (lot C, D-GD-24) : case « Libellés » par couche, bouton de la barre d'outils (Alt+L), valeur
  abrégée en thématique, glyphes Noto Sans hébergés (latin).
- Palettes et classes (lot D, D-GD-25) : méthodes dont seuils naturels de Jenks, 2 à 10 classes, palettes ColorBrewer,
  inversion, couleur par classe depuis la légende.
- Arbre d'indicateurs (lot F, D-GD-26) : thèmes, familles, recherche sans accents.
- Mini-carte de situation (Alt+M) et impression directe (Alt+I, mêmes droits que l'export) (lot G, D-GD-27). Lots A2 à G
  livrés.
- Navigation territoriale permanente (lot H, D-GD-28) : barre pays › niveaux toujours affichée, découpage en base
  (`geodata_pays`, `geodata_territoires`) chargé depuis les fiches qui déclarent `territoire` ; Maroc (HCP, 4 niveaux)
  d'abord. En préproduction, le découpage arrive avec l'import automatique au démarrage, sans réglage (D-GD-29).
- Rubrique « Indicateurs » du catalogue (D-GD-31, étape 1) : un indicateur actif pour toutes les couches chargées qui le
  portent ; hors périmètre : entité par la barre, multi-indicateurs. Consolidation D-GD-32 : l'indicateur n'est jamais une
  coloration (liste « Coloration » = couleur unie / une couleur par entité seulement), sa valeur s'affiche en texte propre
  sur chaque entité, case « Afficher l'indicateur — [nom] » cochée par défaut, indépendante de « Libellés (nom) ».
- Sélection par nombre de clics (D-GD-34) : 1 clic → plus petit niveau, clics rapides suivants → niveaux au-dessus ;
  couches chargées ou, carte vierge, découpage du pays courant en base ; double-clic sans zoom.
  Correctifs téléphone du 28 octobre 2026 : fiche différée après la série de tapes (#358, `d921230`) ; fenêtre de la
  série à 600 ms et clic daté à l'événement d'entrée (#359) — vérifié Pixel 7, cadence humaine, couches HCP chargées.
- Recherche de la carte en mini-barre (D-GD-35) : loupe sous la barre d'outils (Alt+R), barre flottante, même logique ;
  champ retiré de la barre au-dessus de la carte.
- Collections de cartes (D-GD-36) : ensemble ordonné de références, plusieurs collections par carte, menu ☰ « Cartes »,
  mini-barre Enregistrer / Fond ; « Partager » attend une spécification (`COLLECTIONS.md`).
- Onglets et tableau de bord RGPH 2024 (D-GD-37) : `TABLEAU-DE-BORD.md` ; données manquantes (séries 1960–2014,
  concepts en arabe, emplois CEE par secteur) affichées « Donnée non disponible » en attendant des fiches qualifiées.
- Fil de navigation administrative dans la mini-barre (D-GD-38) : ≡ entre Enregistrer et Fond, panneau flottant ;
  un seul panneau de la mini-barre ouvert à la fois (`panneauMini` de la page).
- Fiche : tableaux croisés Milieu × Sexe (D-GD-39, `tableau-croise.ts`) ; palette partagée `--gd-cat-*` (tableaux et
  graphiques) ; écarts de cohérence de 1 publiés par le HCP signalés, jamais corrigés.
- Régions et provinces construites par union des communes (D-GD-33) : plus aucun contour geoBoundaries livré ;
  `construire_niveaux.py` après `preparer_hcp.py` (ou seul) ; 16 communes HCP sans contour OSM à reprendre à la source
  (liste dans `CONTOURS-NIVEAUX.md`) ; deux lacunes de couverture (Ifrane 105 km², Kénitra 13 km²) signalées.
- Une seule source par niveau administratif (D-GD-30) : couches HCP sous « Limites administratives », geoBoundaries
  retiré du catalogue (fiches dans `sources/references/`), métadonnées de source suivies par la fiche.
- Règle permanente (D-GD-29, `AGENTS.md`) : interface et base de données toujours distinctes ; aucune donnée dans
  l'application. Tous les fichiers de données livrés sont archivés en base (`geodata_fichiers`) à chaque démarrage de
  l'API, et toutes les fiches livrées sont préparées et publiées par la livraison elle-même (aucun compte, aucun réglage :
  `PREPROD_GEODATA_IMPORT_AUTO_PAR` est devenu facultatif), retraits appliqués, découpage territorial écrit. Aucune suite
  engagée sans demande du maître d'ouvrage.
- Arabe là où il est nécessaire (D-GD-21) : une donnée publiée seulement en arabe (noms des douars) est affichée en
  arabe (rtl, jamais traduite) ; sinon le français seul.
- Indicateurs communaux complémentaires (D-GD-20) : logement urbain, transport domicile – travail, CEE ; régénération :
  `preparer_hcp.py --excel … --indicateurs … --logement … --transport … --cee …` (fichiers HCP hors dépôt, empreintes
  dans les fiches).
- Navigation par niveaux (lot B, D-GD-19) : fil « Maroc › … », Retour (Alt+↑), « Voir ses … » dans la fiche (Alt+↓).
  Prochain lot : E (fiche territoriale par thème, ventilations, impression).
- Priorité HCP (D-GD-18) : couche `hcp-rgph2024-villes` (258/338 villes avec les effectifs du HCP), extraits OSM des
  communes / villes / arrondissements sans fiche importable (`donnees/osm-extraits.json`), recherche HCP d'abord.
- Contours colorés et hiérarchie des limites administratives (D-GD-16).
- Fournisseurs de fonds dans Paramètres, MapTiler par défaut (D-GD-15).
- Sources ouvertes (D-GD-12) : 29 couches OpenStreetMap / OurAirports livrées avec leur fiche (15332 objets).

- Analyse de la carte FeenWay (30 octobre 2026) : `ANALYSE-FEENWAY.md`, pistes P1 à P3.
- Lot « Lecture de l'emprise » (D-GD-40, demandé par le maître d'ouvrage le 30 octobre 2026) : synthèse de la vue
  (Alt+V), regroupement des points dans les tuiles (Alt+G), état de la carte dans l'adresse et « Copier l'adresse de
  cette vue » (Alt+K), zoom affiché. Fusionné par la PR #367 (`603504f`), CI verte. Suites possibles de l'analyse, non engagées : P1-6
  (Plan / Satellite), P2, P3.
- Lot « Zone d'étude qui filtre » (D-GD-41, demandé le 30 octobre 2026) : filtre de zone sur la carte, la table et la
  synthèse ; puce et Alt+Z ; `z=` dans l'adresse ; tableau de bord non filtré, signalé. Fusionné par la PR #369 (`976cd17`), CI verte ; branche
  `ccr-9ee33f24-q1rmt0` repartie de `main` après la fusion de #367.
- Programme des lots restants de l'analyse FeenWay (demande du maître d'ouvrage du 31 octobre 2026, « non-stop ») :
  P1-6 Plan / Satellite (D-GD-46, PR #372), puis D-GD-47 à D-GD-53 (état des couches, pastilles, proximité, synthèse
  d'une entité, fiabilité déclarée, barre du bas, pistes évaluées) dans une seconde PR. Restent hors délégation :
  libellés arabes sur la carte (décision MO) et champ continu (source qualifiée à fournir).
- Prix des quartiers (D-GD-54, décision du maître d'ouvrage du 31 octobre 2026) : FeenWay comme **source provisoire**
  (préproduction et développement seulement, `GEODATA_SOURCES_PROVISOIRES=oui` réglé dans `deploy/preprod/compose.yml`),
  schéma commun et préparation génériques pour les sources futures. À faire par le maître d'ouvrage : choisir une source
  qualifiée de prix ; la brancher par `scripts/geodata/sources-prix/` puis retirer FeenWay (procédure dans le README de
  ce dossier).
- D-GD-55 (1ᵉʳ novembre 2026) : prix visibles dès la pastille, coloration selon l'indicateur actif et légende sur la carte.
- Données du MTNRA (D-GD-43, 30 octobre 2026) : administrations et services publics de maps.service-public.ma
  (data.gov.ma, 2022, ODbL), fusionnés depuis avec OSM (D-GD-45), importés au démarrage comme les autres fiches, avec
  rapprochement provincial du RGPH. Le fichier des douars fourni le même jour (même empreinte que l'annexe livrée) est
  repris en entier : 22 compléments par douar, trois tableaux dans la fiche ; originaux archivés. En attente : contrôle
  par commune (contours communaux complets) et « Concept Prix » (module à spécifier).
- Services publics fusionnés (D-GD-45) : au déploiement, 13 couches `services-publics-*` (MTNRA + OSM, 19 797 objets)
  sont publiées, puis les couches OSM administrations, santé et gares sont retirées du catalogue (leurs objets sont tous
  dans la base fusionnée).
- Alignement des contours (D-GD-44, 30 octobre 2026) : `ALIGNEMENT-CONTOURS.md`. Après déploiement, vérifier en
  préproduction autour de Tétouan qu'une carte récente ne montre aucun décalage, et qu'une carte ancienne affiche
  l'alerte de version antérieure.

## Prochaine action

Catégories (D-GD-14) : en préproduction, menu ☰ → « Données » avec un compte « gestionnaire-donnees » pour créer,
renommer, ordonner ou supprimer une catégorie et y ranger des couches ; les autres comptes voient les catégories en
lecture seule.

HCP (lots A et A2), après déploiement de `main` en préproduction : importer les 4 fiches
`hcp-rgph2024-population-regions`, `-provinces`, `-communes`, `hcp-rgph2024-arrondissements` et `hcp-rgph2024-villes`
(même commande, une
fiche à la fois avec `--fiche <clé>`). Régénération : `python3 scripts/geodata/preparer_hcp.py --excel <population
légale> --indicateurs <indicateurs>` (fichiers hcp.ma, empreintes consignées dans les fiches). Puis, avec un compte
« gestionnaire-donnees », retirer du catalogue `osm-mar-communes` et `osm-mar-villes` (doublons des couches HCP, D-GD-18).

Préproduction, après déploiement de `main` : importer les sources ouvertes en une commande
(`sudo docker exec fadi-preprod-app-1 node apps/api/dist/geodata-reference.js --fiche toutes --preparateur <compte>
--publier-par <compte>`), puis recette d'usage. Mise à jour des couches OpenStreetMap : relancer
`scripts/geodata/extraire_sources.py` sur des extraits récents (nouvelle empreinte = nouvelle version). Production selon
`RELEASE-V1.md` (phase B `fadi-prod-auto` absente : une Release seule ne met rien en production).

## Tests et preuves

Voir `VERIFICATION.md`. La suite API `apps/api/src/routes/geodata.test.ts` ne tourne qu'avec la base attestée DB-3 de la CI.

## Risques et blocages

Aucun blocage technique. Droits des indicateurs officiels non qualifiés (aucun publié). Aucun fond externe ni géocodeur configuré par défaut.

## Arrêt sûr

Tables additives ; retour arrière par `GEODATA_ENABLED=false`, sans perte de cartes. Aucune migration destructive, aucune production touchée.

## SU-6 — point de reprise (6 décembre 2026)

SU-6a (contrats purs) fusionné (#723). Prochaine action : SU-6b, tables `geodata_champs_*` chargées
depuis des versions qualifiées seulement, puis SU-6c (rendu, niveaux affichés). Grille E0–E3 et plan :
`source-universelle/SU-6/PLAN.md`.

SU-6b fusionné (#732). SU-6c sur `claude/geodata-su6c-client` (volet « Champs et récits », Alt+F). Prochaine action :
SU-7 recette ; un vrai champ n'apparaîtra qu'avec une source qualifiée qui en publie (fiche + `champs/*.json`).

## SU-7 — point de reprise (6 décembre 2026)

SU-6c fusionné (#743). SU-7a sur `claude/geodata-su7-recette-p118` : recette `recette-p118.mjs` (CI : KML synthétique).
Prochaine action : SU-7b, passage réel avec le fichier P.118 du maître d'ouvrage (`P118_KMZ`, `OUT` hors dépôt) ; mode
d'emploi dans `source-universelle/SU-7/PLAN.md`.

## Colorgram CG-E — point de reprise (6 décembre 2026)

CG-E1 (carte 2D) fusionné (#726). CG-E2 sur `claude/colorgram-cg-e2` : contrat commun des adaptateurs
(`colorgram/adaptateur.ts` : `resultat2D`, `renduColorgram3D`, garde de révision) et présentation figée pour Studio.
Aucune scène 3D GeoData ni carte « Analyse du Site de Projet » n'existe encore dans le dépôt : leur branchement se fait
quand elles existent, par ce contrat. Prochaine action : recette CG-D T4 et T6 sur `data-gd-colorgram`.

## SU-2 — point de reprise (5 décembre 2026)

Qualification documentaire P1 faite sur la branche `claude/geodata-su2-qualification` (non poussée par l'agent ; le
superviseur pousse et ouvre la PR). Reprise : `source-universelle/SU-2/QUALIFICATION.md` § 2 (13 candidats restés C) et
§ 4 (30 fiches D sans licence lue). Toute modification du registre se contrôle par
`node scripts/geodata/verifier-registre.mjs` ; le format (schéma `source-registry-seed/2`) est celui que SU-1 charge en
base : ne pas renommer de champ ; les droits documentaires n'autorisent aucune exploitation (porte d'acquisition SU-1/SU-5).

## Colorgram — reprise (5 décembre 2026)

PR #704 (CG-A + CG-B + CG-D, `claude/project-thread-lhoeos`). Prochaine action : CI verte sur la tête, fusion par la
veille, puis CG-C (stockage) et CG-E (rendu 2D/3D) qui branchent l'hôte `PageGeoData({colorgram})`. Brancher la
recette CG-D dans la CI (`CGA_DIR=packages/geodata-model/src/colorgram node --experimental-strip-types --test
tests/recette-colorgram-cgd/*.test.mjs`). Retour arrière : revert du merge commit (aucune migration).

## Colorgram CG-C — reprise (5 décembre 2026)

Persistance Colorgram prête en local sur `claude/colorgram-cg-c` (base : tête de #704, arbitrage de Roch : #705 fermée). Prochaine action : après la
fusion de #706 (SU-1) et de #704, rebaser sur `main`, ouvrir la PR, faire passer la suite DB-3 `geodata-colorgram.test.ts` en CI.
Coordination : la migration 0028 redéfinit `geodata_fichiers_role_check` en reprenant `registre` (SU-1, 0023) ; toute
migration SU ultérieure qui redéfinit cette contrainte doit garder `colorgram`. Les deux fichiers du catalogue
(`docs/geodata/sources/colorgram/`) sont remplis (part de Codex 1 reprise par Claude) : 23 ambiances, 120 palettes. Retour arrière : expand pur —
l'image précédente ignore tables, colonne et rôle ; retirer les routes et la colonne lue suffit côté code.

recette CG-D (`apps/web/e2e/colorgram/`, commandes dans `colorgram/CG-D/matrice.md`) dans la CI. Retour arrière : revert du merge commit (aucune migration).

## SU-3 — Site de projet (5 décembre 2026, 18 h 25, heure suisse)

- Branche `claude/geodata-su3-site-projet` (agent spécialiste) ; le superviseur pousse, ouvre la PR, suit la CI.
- Livré : site privé (`geodata_sites`, migration 0023), import KML / KMZ lu dans le navigateur (jamais envoyé), dessin,
  reprise d'une zone d'étude ou d'un emplacement, périmètres déclarés (non définis par défaut), garde de confidentialité
  côté serveur (site actif ⇒ aucune lecture distante), volet « Site de projet » (Alt+B).
- Prochaine action : CI (suite DB-3 `geodata-sites.test.ts`, migration montée de version), puis décisions du maître
  d'ouvrage listées dans `source-universelle/SU-3/PLAN.md` § Choix à valider (convergence avec `sites_projet` d'abord).

## SU-1 — Registre universel en base (5 décembre 2026)

- Branche `claude/geodata-su1-registre-en-base` (mission, plan, historique : `source-universelle/SU-1/`). Reprend #688
  (à fermer au profit de la PR SU-1 une fois celle-ci fusionnée).
- Prochaine action : PR par le superviseur, CI verte (dont `geodata.mjs` et la montée de version des migrations), fusion.
  Si un autre lot a fusionné une migration 0023 avant, renuméroter 0023 / 0024.
- Pour SU-2 : garder le format `source-registry-seed/2` ; tenir `comptages` à jour (un écart refuse le registre) ;
  `verification_connecteur` / `couverture_effective` = `verifiee` seulement avec preuve ; `autorisation_exploitation`
  reste `false` (refus du modèle et CHECK en base). Pour SU-4 / SU-5 : lire les modalités et la porte dans
  `geodata-model` (`src/registre/`), ne pas les redéfinir.

## SU-5 — Acquisition contrôlée (5 décembre 2026)

- Branche `claude/geodata-su5-acquisition` (mission, plan, choix structurants, historique : `source-universelle/SU-5/`),
  partie de la branche SU-1 : à rebaser sur `main` après la fusion de SU-1 (#706).
- Prochaine action : PR par le superviseur ; CI verte (dont la suite DB-3 `geodata-acquisitions.test.ts` et la montée de
  version des migrations). Migration **0027** : renuméroter si 0025 / 0026 (SU-3 / SU-4) ne sont pas fusionnées dans cet
  ordre.
- Après SU-3 : brancher `sortieRefusee` de la garde de confidentialité dans `GardeSortie`
  (`lib/geodata/acquisitions/execution.ts`, `gardePorteePrivee` en place).
- Exploitation : le travailleur tourne dans le service qui sort vers Internet (`terrain-import`), jamais dans l'API ;
  aucun service ni cadence n'est ajouté au déploiement dans ce lot. Un plan hybride exige
  `GEODATA_TERRAIN_DISTANT_TTL_S` (même valeur pour le service distant et le travailleur).
- Décisions ouvertes (non bloquantes) : contrôle « quatre yeux » auteur ≠ autorisant ;
  bornage d'octets de la chaîne d'import pour les fiches qualifiées à adresse.

## SU-4 — Matrice de disponibilité (5 décembre 2026)

- Branche `claude/geodata-su4-disponibilite` (mission, plan, historique : `source-universelle/SU-4/`), partie de SU-1 :
  rebaser sur `main` après la fusion de #706. Migration 0026 (renuméroter si un autre lot la prend avant).
- Prochaine action : PR par le superviseur, CI verte (dont `geodata.mjs`, `migration-montee-version`), fusion.
- Ajouter une fiche livrée : la rattacher (ou la motiver dans `fiches_non_rattachees`) dans
  `registre/disponibilite-correspondances.json` et tenir `comptages` à jour (test du fichier livré). SU-2 : toute
  nouvelle valeur de `territoire_declare` reste « indéterminée » (candidat) tant qu'elle n'est pas lue dans ce fichier ;
  `couverture_effective = "verifiee"` fait passer une source nationale à « couverture vérifiée ».

### Suite de la PR #790

Rejouer la recette GeoData avec le correctif de synchronisation P3-4 et contrôler le stockage des artefacts Actions. Le témoin local Chromium a réussi. L8-A et L8-B restent bloqués avant lecture du SHA servi en préproduction.

Sur `7bc1c8f27`, les étapes GeoData, terrain et SU-7 du [job navigateur](https://github.com/RachEma-ux/Fadi/actions/runs/48374378254/job/148555021922) ont réussi. Le contrôle Codex, tentative 3, a encore rencontré le quota après nettoyage. Le correctif suivant permet de réessayer la lecture d’une référence ouverte depuis Données.

Reprise après les deux échecs navigateur de 57e0954ff. Vérifier le retour de la caméra thématique et le triple clic dans la tranche complements. Le scénario de clic utilise le point testé avant les changements de taille de fenêtre.

### Reprise après assemblage L0–L8 de la PR #790

La décision du maître d’ouvrage valide la matrice métier de référence du plan. La chaîne `geodata:import-reference -- --registre-sources` installe la génération validée, la réimportation est idempotente. La projection métier est disponible dans Données → Domaine et famille → Classement des domaines. La consultation des références documentaires conserve les décisions SU-5.

Vérifier les contrôles du SHA courant de la PR et le rapport lié dans STATUS. Après intégration par le circuit Fadi, vérifier /version avec une session autorisée, puis L8-A et L8-B en préproduction avec des jeux réels. Le test navigateur local L8-B utilise deux diagnostics synthétiques.

## Design Source · Reprise SRC-6ab (7 décembre 2026, UTC)

- Reprendre la branche `codex/src-6ab-qualification-essais` et relire [le backlog](../../../analyses/missions/SRC-6ab-backlog.md) et [l'instruction dans #692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475881177). La revue croisée Codex A porte sur la tête publiée `34ce8caa`. Son P2 est documenté dans le dossier de qualification et le scénario 10.2.
- Pour SRC-6a, ouvrir les pièces primaires GLO-90 et relever l'identité de la version, les droits et la couverture sur un banc autorisé après PR-S1. Soumettre les preuves à la porte Q. Les valeurs HCP « indisponible » se lisent à la source et sont mappées `non-publiee` dans la version livrée. Consigner le constat sans modifier le mappage dans PR-S7.
- Pour SRC-6b, vérifier PR-S5 et les fonctions SRC-4 du banc, puis jouer les quatre parcours du [cahier](source-v4/ESSAIS.md) avec des sources qualifiées. Laisser chaque scénario non joué tant que son prérequis manque. Réserver le P.118 réel à l'original privé autorisé.
- Avant l'annonce de remise, rebaser sur `origin/main` en conservant les points de reprise PR-S0 et PR-S7, vérifier la continuité et les tests, puis demander la revue de la tête. Les contrôles DB-3 passent par la CI. Le push de suivi et la création d'une PR passent par #692.

## Cadrage de la Carte · F9-010 et X-263 (25 décembre 2026, Zurich)

Branche `claude/project-thread-y76nij-gd-cadrage` sur `claude/project-thread-mubwy4-garde` 96eae096a. Point de reprise :
tout cadrage automatique nouveau doit consulter `deplaceeParPersonne` (PageGeoData) pour ne pas reprendre la vue d'une
personne qui a déjà bougé la carte. Deux rouges de la base, hors de ce lot : `plafonds.test.ts` (586/584 couleurs hex)
et `scripts/ci/workflows-lisibles.test.mjs` (« : » non cité, ligne « Publication des versions » de ci.yml).

## Synthèse de la vue · C02-184 (25 décembre 2026, Zurich)

Branche `claude/project-thread-y76nij-gd-c02` sur `-gd-r1` c59570c25. Point de reprise : toute relecture de la vue passe
par `synthese-vue-ops.ts` (clé de lecture par couche) ; ne pas réintroduire un jeton global qui ignore la réponse d'une
lecture encore attendue.

## Reprise E64 · export de carte

- `taille-image.ts` cadre le PNG. `export-carte.ts` compose les feuilles et utilise la police déjà livrée par Fadi.
  Le PDF conserve une place pour les textes dont le navigateur doit dessiner les glyphes.
- La recette Chromium couvre la taille de la vue, les dimensions choisies, les feuilles A3 et A4, le détail au 1:100
  et le texte arabe. La tranche `complements` l'exécute sur base jetable.
