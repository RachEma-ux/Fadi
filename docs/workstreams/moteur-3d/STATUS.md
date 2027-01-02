# Noyau 3D partagé (moteur-3d) — Statut

Mis à jour : 2027-01-02 (UTC).

## Export SVG du diagramme : contrôle par un essai sur base (02.01.2027)

- **Implémenté, en PR, non fusionné** : la recette HTTP du lot 15, que rien ne lançait, est remplacée par l'essai sur base
  `geodata-export-svg.test.ts` ; [fiche du raccordement](LOT15-RACCORDEMENT-SVG.md) et `HANDOFF.md` mis à jour. Aucun changement du moteur 3D.
- **Non vérifié localement** : cet essai demande une base DB-3, il est joué par la CI.

## Ombres d'un lien de consultation · EXT-287 (01.01.2027)

- **Implémenté en local, non fusionné** : dans un lien qui comprend l'étude d'ombres, le lecteur choisit la date et l'heure, rejoue la
  journée et reprend les heures de l'auteur, sans rien enregistrer ; site sans nord « non évalué ». Recette `planche-ombres-lien`.
- **Sol de la Planche** : il reçoit maintenant les ombres quand « Au sol » est coché, sans dessin de plus (41 avant et après sur P.118) ;
  image identique au pixel sans ombres, ou « Au sol » décoché.

## Session de dessin (01.01.2027)

- Session de dessin : suivi des numéros et messages de refus. Recette `planche-ombres-session`.

## Critères d'acceptation (01.01.2027)

- **Critères relus sur `main@9c4879940` (#971), CI verte : 15 sur 18 prouvés, dont 6, 13, 14 et 16 ; J5 prouvé, J6 en partie** ([fiche](CRITERES-ACCEPTATION.md)). Restent 4 et 10 (lot local posé sur #972), puis 7 (E33, E58).

## Témoin P.118 de bout en bout · E95 (01.01.2027)

- **Implémenté en local, posé sur #972 (`fca2cb1de`), non fusionné** : une recette crée, modifie, annule, rétablit, rouvre, exporte et relit
  P.118 dans l'Atelier, le Studio et la Planche ; plan, coupe, façade et IFC de la même révision concordent au micromètre ; identité d'un objet
  suivie d'un module à l'autre.
- **Cases acceptées** : P118-10 et P118-12. **Cases refusées, motifs mesurés** : les dix autres ([tableau](../../planche/analyses/LOD-2-backlog.md)).

## Critères 4 et 10 · référence et mesures de P.118 (01.01.2027)

- **Implémenté en local, posé sur `af69e913c`, non fusionné** : baisse de 69 088 à 67 624 triangles expliquée au triangle près, référence contrôlée par un essai et par `moteur-3d-sans-gpu`, comparaison avant et après ([DESSIN-P118](ce-07/DESSIN-P118.md)), imports du fil d'aperçu contrôlés après assemblage. Posé ensuite sur #972, 67 312 : les 26 ouvrages de la rampe y sont pleins, dessinés une fois.
- **Budgets approuvés** par le coordinateur, dans la même fiche ; 20 dessins par image au plus dans la Planche, contrôlés par `gde-p118`.

## Compute Engine, première tête · PR #969 (01.01.2027)

- **Implémenté, en PR #969, non fusionné** : tête remise `65a760092` (48 lots relus, E25, E27, étalon DXF ET-A-09), reportée sur main `17fc6a8a2` sans fichier commun ; aucune migration.
- **Vérifié sur la remise** : types, constructions, essais écran, modèles, scripts, API sans base, 9 recettes, essais de préproduction (424). **Non vérifié localement** : DB-3, joué par la CI seulement.

## E19–E23 · Feuilles, catalogue et diagrammes GeoData

La reprise sur la tête d’E30 couvre les feuilles exportées, le catalogue thématique, les analyses du bâti, l’échange vectoriel et la vue 3D du diagramme. Les éléments déjà livrés sont conservés. L’anglais est livré dans un fragment distinct après les trois clés E66. Relecture et cycle d’intégration en cours.

## LIV-021 · Impact sur le relief et admission du semis (26.12.2026)

Implémenté localement dans les modèles Planche et Atelier. Les [témoins de superposition](recette-10-terrain-superposition.mts) contrôlent la sélection, la stabilité du GlobalId IFC, le datum, les facettes et la lacune centrale. Les contrôles sont appelables par les hôtes. L’intégration à une interaction navigateur reste distincte.

[Complément demandé en contre-revue](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8080675038) · Même clé XY au micromètre en admission et dans `terrain.creer`. Le témoin rejoue le refus et la création native. La clé de révision de la Planche inclut l’identité du dessin.

## E25 · Version du calcul des documents (26.12.2026)

La version de calcul entre dans les empreintes des vues, feuilles et maquettes IFC au-delà de la version initiale. La version 1 conserve les empreintes existantes. Les aperçus de l’Atelier et les images des champs GeoData sont décrits dans le [registre des caches](ce-06/REGISTRE-CACHES.md). Les cinq suites ciblées passent en local (44 tests).

## Deuxième tête « 3D Engine et Diagrammes » (25.12.2026)

- **Implémenté, en PR #956, non fusionné** : `06a944420` sur #954 (`babb1b256`), sans migration ; cinq lots relus favorables : mur courbe et quantités de l'Atelier (`a85cc4d1c`), feuille composée GeoData (`45de92ee5`), X-191 complément de la feuille (`3ef9ede47`), visite, sols et fenêtres (`0e3a41f6f`), X-221 unité des fichiers STEP (`c4585147e`, écart de réunion relu : `lireSolidesStep` lit l'unité, refuse un fichier sans unité et rend des mètres).
- **Non vérifié localement** : DB-3 (dont `atelier-exact.test.ts`), joué par la CI seulement.

## CE-06 · registre des caches (25.12.2026)

- Les suites Studio 06 (#940) reprennent l’entrée de `apps/api/src/lib/geodata/terrain/empreinte-derive.ts` déjà inscrite sur main par `5075a3efa5`. Le registre conserve une seule ligne pour ce cache de 32 empreintes SHA-256 de dérivés de terrain.

## GDE-L04 · gabarits, preuve L02 et témoins DB-3 (21.12.2026)

- **Intégré sur la pile GDE, non fusionné.** Suite DB-3 `geodata-gde-gabarits-postgis` (T07, R3, `preuves()`, topographie et COG avec les témoins L04-R4), jouée en local sur base migrée (4/4) ; tuile d'altitude décodée par `pngjs`. Écart `preuves()` / `VERSION_CONSULTABLE` (consultation, stockage, tuiles, registre des prix) documenté. [Fiche](GDE-L04-GABARITS.md)

## État

**Accepté** pour la décision d’architecture le 3 décembre 2026. L’étape 1 est fusionnée (PR #559) ; aucun code 3D déplacé par cette étape.

## A11, service commun de superpositions (25.12.2026)

- **Écrit, non fusionné.** `lib/moteur-3d/superpositions.ts` reçoit le résultat d'une analyse (révision, unité, source, points)
  et rend la plage, les classes, les points sans valeur et les couleurs, ou le motif d'un refus. Légende commune dans
  `components/superpositions/`. Branchées : les quatre cartes solaires de la Planche (heures, irradiation, ombres cumulées,
  ombre sur les voisins) ; `LegendeAnalyse` et les calculs de couleurs en double sont retirés. [Fiche](A11-SUPERPOSITIONS.md)

## GDE-L06, vue 3D préparée depuis l'écran (22.12.2026)

- **Codé, non fusionné** : encadré de préparation, carte de référence unique et reprise, calques bloquants nommés, échec dit tel quel. Recette `gde-p118.mjs` sur base jetable locale : 15 vérifiés, 2 partiels (L08, L09), 0 échec ; la CI fait foi. [Fiche](GDE-L06-VUE-3D-ECRAN.md)

## GDE-L13, fin du démonstrateur P.118 (22.12.2026)

- **Codé, non fusionné** : mesures de l'axonométrie, robustesse, récit de démonstration, partiels levés, sections du récit et légende pliées par défaut (visa), récit gardé quand la preuve est à refaire. Recette `gde-p118.mjs` sur base jetable locale : 14 vérifiés, 3 partiels (L06, L08, L09), 0 échec ; la CI fait foi. Vraie carte graphique non évaluée. [Fiche](GDE-L13-FIN-P118.md)

## Critères d'acceptation relevés un à un (lot E08, 25.12.2026)

- Relevé sur `main@fc211bfcc` : 11 critères prouvés, 7 incomplets, chacun avec son manque et son lot.
  [Relevé](CRITERES-ACCEPTATION.md). La liste de 20 citée par le volet Mission Dot n'a pas été retrouvée ; les 18 critères du concept V3 font foi.
- Phase P4 : visite, designers, IA et J4 prouvés ; J5 et J6 restent ouverts. Lot E66 joué en local le 25.12 : J5, J6 et T11 passent ([détail](CRITERES-ACCEPTATION.md)).
- Matrice GDE-01 à GDE-14 et T01 à T12 remises au code de main dans l'[audit](AUDIT-8-0.md). Matrice de convergence des vues
  3D reprise plus bas.
- Les sections datées qui suivent gardent leur texte d'origine : « non fusionné » s'y lit à leur date. A7, A8, A13, A16a, A16b
  et A17, les lots GDE-L01 à L13 et A15 sont sur main.

## A11, service commun de superpositions (25.12.2026)

- **Écrit, non fusionné.** `lib/moteur-3d/superpositions.ts` reçoit le résultat d'une analyse (révision, unité, source, points)
  et rend la plage, les classes, les points sans valeur et les couleurs, ou le motif d'un refus. Légende commune dans
  `components/superpositions/`. Branchées : les quatre cartes solaires de la Planche (heures, irradiation, ombres cumulées,
  ombre sur les voisins) ; `LegendeAnalyse` et les calculs de couleurs en double sont retirés. [Fiche](A11-SUPERPOSITIONS.md)

## Stock A7, A8, A13, A16a et A17 (22.12.2026)

- **Reporté sur le groupe B** (`0022fc346`), non fusionné, branche `claude/project-thread-6w26s6` : un commit par lot, un
  correctif A8 / lecteur et les retouches du visa. A7 et A8 : vue Planche et vue 3D Studio sur les primitives communes.
  A13 : quatre profils de rendu, en extension désactivée au départ. A16a : scènes ajoutées au plan de vol. A17 : lien « Moi
  seul » par défaut, migration `0106` ; un membre lit la copie sans position.
- Preuves locales : types, modèle (4 373), interface (1 480), recettes `planche-profils-rendu`,
  `planche-designer-presentation`, `planche-publication-interactive`, `planche-publier-presentation`, lecteur, ambiance,
  étages éclatés, plan de vol, irradiation, `studio-rendu`. `sandbox-presentations.test.ts` : en CI seulement (DB-3).
- Non repris : raccord des calques du lecteur, prévu avec le lot 11 de la mission #682.

## Compute Engine : stock B8, B9, B3-b et B5-b (22.12.2026, heure suisse 16:50)

- **Implémenté, non fusionné** : `claude/project-thread-md3w9j`, au-dessus du groupe B (#914).
- **Vérifié localement** : types, construction, essais du navigateur et des paquets touchés ; soleil comparé avant et après (246 960 positions et 840 silhouettes identiques ; seules changent les positions au pôle et au zénith, corrigées, et un mur isolé ouvert sous un soleil rasant, 0,25 h par jour au plus) ; neuf imports de la Planche identiques ; migrations 0101, 0102 et 0105 appliquées sur une base neuve ; huit recettes Chromium vertes.
- **Non vérifié** : suites DB-3 (`studio-jobs-bail.db3.test.ts`, `outbox-bail.db3.test.ts`, `sandbox-planches-c5-hors-fil.db3.test.ts`), jouées par la CI seulement.

## GDE-L13b, lots L06 à L11 sur P.118 (22.12.2026)

- Recette `gde-p118.mjs` : emplacements « à compléter » remplacés par des contrôles écrits, joués sur base locale le 22.12 : 9 vérifiés, 6 partiels, 0 échec (axonométrie, éclaté, repères, catalogue, lecteur de timeline, GLB) ; état `partiel` pour ce qui ne peut être prouvé sur ce jeu, nommé. L08 lit la preuve du serveur ; sélection gardée en Plan (défaut d'écran corrigé). [Fiche](GDE-L13b-P118.md)

## GDE-L13a, jeu P.118 et recette transversale (21.12.2026)

- **Reporté sur main** `e3747d47` avec GDE-L11 (22.12.2026), L04 et L10a désormais vérifiés par la recette. Remis d'abord sur `f5d7e0ba` : manifeste `apps/web/e2e/donnees/gde-p118.json` (références et empreintes de fiches qualifiées), recette `gde-p118.mjs` (L01 à L05, L10a si présent ; L06 à L09, L10b, L11 « à compléter »), rapport par lot. En `E2E_HORS`, CI `complements`. Non jouée sur le poste (ni PostgreSQL ni Chromium). [Fiche](GDE-L13a-P118.md)

## A14.3, appel d'un schéma par un paquet métier (21.12.2026)

- **Livré en patch, non fusionné** sur `claude/project-thread-6oy8qh-f18-angles@7990a7cc` : protocole des extensions
  1.15, `schemas.lister` et `schemas.executer` (CG-9), refus `schema_refuse` (CG-7). Preuves locales : tsc modèle et web,
  12 tests de modèle et 5 tests de l'hôte (CG §12). Écarts visés : pas de graine, pas de recette navigateur.
  [Fiche](../../../analyses/missions/voie-a-lot-14-mission.md#a143--appel-dun-schéma-par-un-paquet-protocole-115-21122026)

## K1, contrat GeoData → Atelier / Planche : fiche de clôture (20.12.2026)

- **Codé, non fusionné (22.12.2026, K1-R)** : comparaison emplacement / nord / ±0,00 / système vertical (`comparaison-k1.ts`), relief partiel (`raccord-k1.ts`), garde `k1-cloture.test.mjs` 4/4 resserrée au producteur et au lecteur nommés ; recette `k1-raccord.mjs`. Section « Terrain du site » retirée de l'Atelier (aucune position déclarée), gardée dans la Planche ; recette `a10-terrain-scenes.mjs` adaptée.
- **Intégré, non fusionné** : [fiche K1](K1-CLOTURE.md) et garde `k1-cloture.test.mjs` (4/4). Aucun changement de produit.

## GDE-L09.0, sources qualifiables des 36 familles (20.12.2026)

## GDE-L05, exports SVG, PDF et DXF du diagramme (21.12.2026)

- **Remis pour vérification** sur la base GDE `4b94e4c7`. Export d'une révision enregistrée sous verdict serveur (migration 0078, remise revérifiée : 409 relancer, 410 ; le 403 initial est retiré à l'intégration, car il était inatteignable), bouton Exporter et Alt+N, panneau `ExportDiagramme.tsx`. [Fiche](GDE-L05-EXPORTS.md)
- **GDE-L05-R3 proposé** (sur `-gde-l05-r2` `33835da9`, sans migration) : composition et encodage hors transaction, débit par compte (demande et remise, 429), purge des exports expirés au fil des demandes, noms de calques DXF uniques, textes DXF sur une ligne. Preuves : `export-diagramme.test.ts` (11), `exports-diagramme-debit.test.ts` (2) ; T04 complété, non joué par l'auteur. [Fiche](GDE-L05-EXPORTS.md)
- **GDE-L05-R4 en vérification** sur `b0d49d53`. Reçu périmé retiré, bouton de nouvelle vérification, refus motivé des feuilles L04, filtre des objets paramétré. T07 Chromium réussi en FR 1 280 et EN 390. T04 étendu, à exécuter sur la base attestée DB-3. [Fiche](GDE-L05-EXPORTS.md)
- Preuves de l'auteur : tests du modèle, typecheck web et API, tests GeoData web, contrôles de frontières et de migration. T04 (PostGIS) et T07 (Chromium) écrits mais non joués sur le poste : à attester par l'intégration. Intégration (21.12) : T04 converti en suite DB-3 `geodata-diagrammes-exports.test.ts`, joué en local sur base migrée ; T07 joué en Chromium FR 1 280 et EN 390.

## GDE-L04b · repli SVG du fond 2D sans WebGL (21.12.2026)

- **Livré en patch, non fusionné**, sur la base GDE `ae0d5613`. Sans WebGL, le plan du diagramme dessine les calques vectoriels en SVG (titre, description, avis visible) au lieu de « Rendu cartographique indisponible » ; aucun pixel inventé. [Fiche](GDE-L04b-REPLI-SVG.md)
- **Vérifié localement** : tsc API et Web, vitest `geodata-model` et Web ciblés, régressions, dépendances, continuité. **Non vérifié** : suite DB-3 (PostgreSQL) et recette Chromium sans WebGL, non jouées sur cet hôte.
- **L04b-R livré en patch** sur `a5deb7f1` : P2-1 (filtre côté serveur avant la borne) et P2-2 (état `refuse` par calque, existence non révélée), avec témoins. Mêmes contrôles locaux ; DB-3 et Chromium non joués ici.

## GDE-d · L06, aperçu axonométrique (20.12.2026)

- **Livré en patch, non fusionné.** [Fiche](GDE-L09-0-SOURCES.md) et [table](GDE-L09-0-SOURCES.tsv) relevées sur `main@465f026c` : 11 producteurs raccordés, 3 testés non raccordés, 6 blocages qualifiés, 8 imports génériques, 8 indisponibles. Comble l'écart GDE-07 de l'audit GDE-L00 (`6b296557`). **Vérifié localement** : garde `gde-l09-0-sources` 5/5. **Non vérifié** : aucune activation de gabarit (lot L09, après L04).

## A15.1 et A15.2, Voie A · consultation spatiale des agents, Planche et Studio (20.12.2026)

- **Livré en patch, non fusionné.** A15.1 : outil Planche `planche_emprises` en lecture seule et `destructiveHint: true` sur les deux propositions (D1 à D4). A15.2 : outil Studio `studio_emprises` en lecture seule, emprises par objet en mètres sur la révision enregistrée, par les seules fonctions géométriques livrées ; familles sans fonction en `non_evalue`. [Fiche A15](A15-AGENT-SPATIAL.md)
- **Vérifié localement** : vitest `atelier-model` `studio/agents` 19/19, API `routes/studio-agents.test.ts` sur base simulée 16/16, garde `a15-cartographie` 4/4. **Non vérifié** : recettes Chromium des agents, suite `sandbox-agents.test.ts` (PostGIS), préproduction.

## A15.0, Voie A · Agent spatial IA, cartographie des outils d'agent (20.12.2026)

- **Livré en patch, non fusionné.** [Cartographie A15.0](A15-AGENT-SPATIAL.md) et [table](A15-CARTOGRAPHIE.tsv) : 14 outils MCP (9 Planche, 5 Studio) classés par niveau, aucun outil d'agent n'écrit. Les trois preuves du concept V3 (ext. 12 : traçabilité, prévisualisation, refus) sont présentes sur les deux serveurs ; aucun outil n'atteint le noyau 3D (manques M1 à M5). Garde `a15-cartographie.test.mjs` dans `test:scripts`. Vitest ciblés 65 + 15 + 23 verts ; suites API sur base et recettes Chromium non jouées. A15.1 attend les décisions listées.

## CE-04, Voie B · B4-c, clôture du cycle global (20.12.2026)

- **Clos côté navigateur et paquets** à `465f026c` : Atelier et Studio déjà sur le client OCCT commun, typecheck et build verts, suites pures et Web sans échec (8 456 réussis : paquets purs 6 037, Web 2 419 ; à part, 1 508 tests API locaux, 48 fichiers API refusés faute de base attestée), licence OCCT 5/5 sur l'artefact. Les délais des tranches 1 et 2 ne se reproduisent ni au repos ni sur un cœur ; aucun délai relevé. **Reste ouvert** : DB-3 en CI, recettes Chromium `p2-noyau-exact` et `studio-exact`. [Fiche B4-c](../../../analyses/missions/voie-b-lot-4-mission.md#b4--ce-04--b4-c--clôture-du-cycle-global-20122026)

## A9, visionneuse Planche : garder (20.12.2026)

- **Décision documentée, visée** : la visionneuse hors ligne reste autonome (WebGL 1, 17 101 octets de script), sans convergence sur `lib/moteur-3d`. Mesures : three réduit 539 755 octets, lecteur commun 1 450 504 octets, échec de three sans WebGL2. [Fiche A9](A9-VISIONNEUSE.md). Garde `visionneuse-a9.test.ts` (CSP, aucune ressource externe, octets reproductibles, WebGL 1, plafond 20 480 octets). Aucun changement de produit.

## GDE-d · L06, aperçu axonométrique (20.12.2026)

- **Remis pour vérification** sur la base GDE `e83d2ac1`. L’aperçu Études charge l’adaptateur GeoData à la demande et installe le lecteur WebGL2 commun après qualification. Picking par couche, version et objet, caméra orthographique et repli sur le plan courant.
- L01-R2 et L02-R sont présents sur la branche GDE. Une géométrie de production suppose un repère et une provenance attestés. Le témoin de recette est synthétique. Les témoins ciblés de l’adaptateur et du lecteur sont vérifiés. Le cycle applicatif et Chromium restent à attester par l’intégration. [Visa](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895992586) · [Créneau](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7896433128)

## G17, diagramme multicouche des Études (20.12.2026)

- **Intégré, non fusionné** : stock 682 repris (cadres 8.3, SVG monocouche, pilote CE-04) et diagramme multicouche GeoData. Documentation sous `GEOSPATIAL-DIAGRAM-ENGINE.md`, `LOT15-RACCORDEMENT-SVG.md`, `RECETTE-15-SVG-DIAGRAMME.md` et `RECETTE-8-3-CADRES.md`. Preuves de l'auteur : typecheck, build, tests web, Chromium FR/EN 1 280 et 390 px ; recette serveur sur base attestée non jouée.

## CE-04, Voie B · Client OCCT commun (20.12.2026)

- **Tranche 2 vérifiée sur son périmètre.** Client commun sur `d62a4de3`, basé sur l’intégration `94b483c0`. Build Web/API, typecheck, 95 tests ciblés, contrôle de licence et recettes P2 14/14 et Studio 27/27 réussis. Le cycle global reste ouvert avec les échecs de délai documentés et DB-3 à attester. [Fiche B4 et preuves](../../../analyses/missions/voie-b-lot-4-mission.md#exécution-et-preuves-de-la-tranche-2) · [Visa client commun](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877432899)

## CE-04, Voie B · Worker OCCT commun (19.12.2026)

- **Tranche 1 vérifiée sur son périmètre.** [Fiche B4 et preuves](../../../analyses/missions/voie-b-lot-4-mission.md). Build et typecheck verts, recettes Atelier 14/14 et Studio 27/27 sur `660412f2`. Le cycle global reste ouvert après les échecs de durée. Le Worker commun a été intégré sur la branche Claude en `4f73913b`, puis main a été reportée dans `94b483c0`. [Quittance d’intégration](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877498590) [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251)

## CE-04, Voie B : lot B4 (7.12.2026)

- B4a : `lib/calcul/gestionnaire-ressources.ts` (C05 neutre, générique sur l'identifiant de moteur, catalogue injecté) ; `modules/studio/chargement/gestionnaire-ressources.ts` garde l'API Studio et injecte `moteurs.ts`. TR-EX-032 (`manager-exact.test.ts`) contrôle les deux fichiers.
- B4b : `lib/calcul/manifold.ts` (manifold-3d chargé une fois par page, conversion maillage ↔ manifold, booléens génériques) ; adaptateurs Atelier et Sandbox recomposés sur ce noyau. Garde d'indépendance du Sandbox : `lib/calcul/manifold` admis.
- Preuves locales : typecheck, tests web 2047 verts, `check-module-deps` ; recettes `planche-lots-4-6`, `planche-volume-compose`, `planche-reduire-maillage` vertes avant rebase. OCCT Atelier / Studio non engagé (option B, après B5).

## Relevés documentaires (Dot, #692, 6.12.2026)

- `ce-00/B0f-COUVERTURE-TESTS.md` : couverture de tests des mécanismes C01 à C48 (niveaux U, D, W, R, I ; exécution locale de Dot, 598 tests, aucun Chromium ni DB-3). Relevé, aucune décision.
- `AUDIT-F17-0.md` : socle solaire F17 déjà livré par #680 ; ne pas réimplémenter. Seul rapport Planche rangé ici, par exception, parce qu'il conditionne B9. Corrigé le 7.12 après la revue de Codex A : l'annulation n'est prouvée que par le job Chromium historique de #680 ; #747 fusionnée (`6931a7eb`) atteint les trois dates en CI, avec Chromium à +60/+60/+60 et parité `Intl` ; le retour à GMT reste à qualifier.
- Relevés Planche rangés sous `docs/planche/analyses/` : `releve-c2-d8.md` (C2.D8 après #740) et `releve-f08-f09.md` (F08.1-9, F09.7-9 : 4 livrés, 3 partiels, 5 absents). Aucun travail ouvert à partir de ces relevés seuls.

## CE-02 / CE-03, Voie B : lots B2 et B3 (7.12.2026) — fusionnée (#756)

- `apps/web/src/lib/calcul/` (ADR-COMPUTE-01) : `ordonnanceur.ts`, `empreinte.ts`, `transferts.ts` (C01, C04, C11, déplacés tels quels), `enveloppe-worker.ts` et `hote-worker.ts` (C02, sans `STUDIO_TOOL_IDS`), `pool.ts` (cœur de C03 : `executeurGroupe` avec accompagnement injecté ; le singleton de ressources et `TRAITEMENTS_STUDIO` restent dans Studio), `protocole-worker.ts`. Anciens chemins Studio = relais `export *` (imports, essais de caractérisation et registre inchangés).
- Pilote B3 : la réduction de maillage de la Planche Sandbox passe par `HoteWorker` (un hôte par calcul, délai 5 s, arrêt garanti, annulation) au lieu de son Worker ad hoc.

## CE-06, Voie B · Clés de calcul et registre B6a/B6b (20.12.2026)

- **Vérifié sur son périmètre** sur `codex/voie-b-lot-6ab` depuis `f1c5e890`. `CleCalcul` sérialise le contrat neutre et produit une empreinte via Web Crypto. Le test Web vérifie 11 entrées de module dans le registre. Build, typecheck, 22 tests ciblés, suite Web et inventaire sur la fusion d’essai réussis. Le cycle global reste ouvert avec les délais hors lot documentés et DB-3 en CI. Les consommateurs gardent leur mécanisme actuel. [Fiche B6](../../../analyses/missions/voie-b-lot-6-mission.md) · [Visa B6a/B6b](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805)

## CE-06, Voie B — B6c, rétention des jobs Studio (7.12.2026)

- **Fusionné** par [#805](https://github.com/RachEma-ux/Fadi/pull/805). La catégorie [`studio-jobs`](ce-06/REGISTRE-CACHES.md#studio-jobs--b6c) est désactivée sans durée administrateur. Le témoin de conservation a réussi sur base attestée. [CI DB-3](https://github.com/RachEma-ux/Fadi/actions/runs/50520664918/job/155885089180). [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475555928)

## CE-06, Voie B — B6e, artefacts terrain et stockage objet (7.12.2026)

- **Fiche acceptée, support à décider** — La [fiche B6e](ce-06/B6E-ARTEFACTS-OBJET.md) compare volume seul, objet seul et miroir pour les exports et dérivés terrain et décrit le comportement des exports après B5 [#753](https://github.com/RachEma-ux/Fadi/pull/753). [Visa documentaire](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475555928)
- Le protocole manuel B0e est intégré sur la branche dédiée à `1ed54181`. Les témoins B6d sur volume sont intégrés sur la branche Compute à `358043cd`. B0e est joué en préproduction ([série du 1.1.2027](ce-00/B0E-PREPROD-2027-01-01.md)) ; la restauration conjointe PostgreSQL/S3 et le choix du support restent à établir. Préproduction non évaluée pour B6e. [B0e](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879711334) · [Témoins B6d](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7880865444) · [Mandat documentaire](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7880785502)

## CE-00 / CE-07, Voie B · Référence B0d et protocole B7a (20.12.2026)

- La [référence B0d](ce-00/B0D-MESURES-REFERENCE.md) et le [rejeu B7a](ce-07/B7A-PROTOCOLE-P118.md) comptent chacun cinq paires valides. Le [relevé de répétabilité](ce-07/B7A-ETAPE-3-REPETABILITE.md) compte deux séries de cinq paires valides et un geste indépendant. Ces preuves portent sur le produit `77c9e5a9`, l’exemple Studio public `p118-exemple-complet` et le banc Chromium Cloud. Les mesures de p95, de gains et de fluidité générale restent non évaluées. [Intégration B0d](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872856498) · [Intégration B7a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874514050)
- Le report depuis `-b0d@3a9aa452` vers la branche Compute rattache le banc, les protocoles et les traces existantes au suivi de B7a. Le pilote CE-07 complet garde son visa propre. [Visa du report](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7882399142)
- **Recette fonctionnelle sur la cible.** Le build Web/API, le typecheck et les 20 tests ciblés passent sur `0c9a2c4a`. Le rejeu Studio P.118 sur PostgreSQL/PostGIS jetable et Chromium a réussi 53 contrôles sur 53. Le cycle global reste ouvert avec les délais documentés sur les sources hors lot et les suites DB-3 en CI. [Périmètre visé](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7882399142)

## CE-00 / CE-01, Voie B : lots B0e et B1 (6.12.2026) — fusionnée (#752)

- `ce-00/B0E-SERVEUR-LOCAL.md` (+ `b0e-essais.sh`, sortie brute) : essais du serveur en local, **non qualifiants** (PostgreSQL 16 local, sans conteneurs). Constat principal : API et travailleur terrain arrêtés à la coupure de la base (correctif [PR #751](https://github.com/RachEma-ux/Fadi/pull/751)). Constat séparé des exports : X1 accusé d'écriture perdu (relevé par Dot), X2 aucun plafond de tentatives, X3 transaction ouverte pendant `gdal_translate`.
- `ADR-COMPUTE-01` **Accepté** (coordinateur, mode auto délégué, 6 décembre 2026 à 22 h 06, heure suisse) : vocabulaire des tâches, trois plans d'exécution, dossier neutre `apps/web/src/lib/calcul/`. Règle `frontieres.json` (lib/calcul ↛ modules, routes, lib/api, lib/auth-context, lib/access, lib/moteur-3d ; lib/moteur-3d ↛ lib/calcul), essai dans `scripts/check-frontieres.test.mjs` (43/43).

## CE-00, Voie B : lots B0a à B0c (PR #748, 6.12.2026) — fusionnée

- `ce-00/B0A-INVENTAIRE.md` : C01 à C34 de l'audit Compute V2 vérifiés à `main@743dbb78` (C23 déplacé dans `lib/moteur-3d`), C35 à C48 nouveaux (Workers Planche, documents Atelier, service worker, files, synchro, acquisitions, temps réel, surveillance, purge, commande terrain, prix).
- `ce-00/B0B-GRAPHE-DEPENDANCES.md` et `b0b-graphe.py` (graphe reproductible) ; `ce-00/B0C-ALGORITHMES.md` (doublons relevés : position du soleil, adaptateurs Manifold, clients OCCT).
- Essais B0e (local, non qualifiant) : l'API et le travailleur terrain s'arrêtaient à la coupure de la base ; correctif en PR séparée. Plafond de tentatives des exports et transaction ouverte pendant `gdal_translate` : constats séparés, préalables du B0e qualifié.

## Voie A, lot A0 — ADR-MOTEUR3D-02 proposée (6.12.2026)

## Voie A, lot A5c — lecteur générique composé par l'Atelier (étape 5, 6.12.2026)

- `apps/web/src/lib/moteur-3d/lecteur.ts` : `Lecteur3D` (scène, caméras perspective et parallèle, moteur par
  `creerMoteur`, taille du canevas, rendu à la demande sans boucle, temps / appels / triangles dans l'objet de mesures de
  l'hôte, capture PNG, libération). Tests `lecteur.test.ts` (4).
- `Scene3D` compose le lecteur : scène, caméras, moteur, taille et `onRendu` lus par accesseurs ; méthodes publiques et
  `window.fadiMesures3D` (même objet) inchangés.
- Recettes locales vertes, base jetable : les 5 qui lisent `fadiMesures3D` (`atelier-nouveau`, `atelier-canevas`,
  `atelier-complements`, `parcours-scenario`, `planche-lot-7`). P.118 : 308 appels, 69 128 triangles, identiques.
- Étape 5 complète sur la branche ; A6 (portage C2) attend sa fusion.

## Voie A, lot A5b — caméras du lecteur (étape 5, 6.12.2026)

- `apps/web/src/lib/moteur-3d/cameras.ts` : `lirePointDeVue` (arrondi au millimètre), `placerPointDeVue`,
  `projeterSurEcran`, `ajusterCameraParallele`. Tests `cameras.test.ts` (3).
- `Scene3D.pointDeVue`, `placerPointDeVue`, `versEcran` et le cadre parallèle passent par le noyau ; le choix des vues
  techniques (dessus, coupes, façades) et l'éclaté restent dans l'Atelier.
- Recettes locales vertes (base jetable) : `atelier-nouveau`, `atelier-complements` (visite, point de vue), `atelier-canevas`.

## Voie A, revue de #754 par Codex A (7.12.2026)

- Mesures de rendu, deux références distinctes : **24 appels** = banc synthétique du lot 0 (scène équivalente P.118 en
  `InstancedMesh`, `docs/atelier/p0-mesures.md` §2), cité par ADR-MOTEUR3D-01 ; **308 appels, 69 128 triangles** = P.118
  complet de la recette `atelier-nouveau` (lots, arêtes et sélection compris), mesuré avant / après chaque sous-lot de A5.
  Le second est la preuve de non-régression de la voie A ; le premier n'est pas rejoué.
- Repli WebGL2 affiché comme WebGPU : `WebGPURenderer` replie de lui-même sur son moteur WebGL2 sans erreur ; le noyau
  déclare ce repli silencieux (`estRepliSilencieux`) : l'Atelier affiche « WebGL2 (WebGPU indisponible, repli) ».
- Seconde revue de Codex A (#692, 7472285599) : un essai WebGPU abandonné qui finissait tard en repli WebGL2 partageait le
  canevas de la scène active, et sa libération en perdait le contexte. Corrigé deux fois : `Vue3D` donne un canevas neuf
  à chaque génération (clé React), et `creerMoteur` lève `MoteurAbandonne` quand l'hôte a renoncé pendant la sonde de
  l'adaptateur, avant de toucher le canevas (tests à deux générations). La sonde demande `featureLevel: "compatibility"`,
  comme three.js (scénario « core absent, compatibility présente » testé). La recette sans GPU attend désormais un nouvel
  objet de mesures et une image de chaque génération, et rejoue un essai WebGPU abandonné aussitôt (14 contrôles).
- Revue de Dot (Chromium réel sans adaptateur GPU) : libérer ce moteur de repli perdait le contexte WebGL du canevas
  (`WEBGL_lose_context`), le `WebGLRenderer` suivant ne dessinait plus rien. Corrigé : l'adaptateur est demandé **avant**
  de toucher le canevas (sans adaptateur : `WebGLRenderer` direct, repli `adaptateur-absent`) ; un repli silencieux de
  three/webgpu est **gardé** (jamais libéré) et annoncé WebGL2. Second défaut trouvé par la recette, déjà présent sur
  main : basculer la case WebGPU (ou revenir en WebGL2) laissait une vue vide, React regroupant « pas prête » puis
  « prête » quand le moteur se crée sans attente ; `Vue3D` compte désormais les générations de scène. Preuve : recette
  `apps/web/e2e/moteur-3d-sans-gpu.mjs` (tranche atelier de la CI), rouge sur cdc76d12 (contexte perdu, 0 triangle),
  verte après (69 088 triangles, 303 appels après repli, orbite, retour WebGL2, aucune erreur).

## Voie A, lot A5a — lots groupés dans le noyau (étape 5, 6.12.2026)

- `apps/web/src/lib/moteur-3d/lots.ts` : `regrouperEnLots` (maillages génériques par clé de l'hôte, tampons fusionnés,
  indices 16 / 32 bits, table premier triangle → objet) et `geometrieDuLot`. Tests `lots.test.ts` (4).
- `Scene3D.majModele` (Atelier) bâtit ses lots par le noyau ; clé, ordre, matériaux et arêtes inchangés.
- Mesure locale P.118 (recette `atelier-nouveau.mjs`, base jetable) : 308 appels de dessin, 69 128 triangles, **identiques**
  avant (tête A4) et après A5a ; recette entière verte.
- Découpage de l'étape 5 : A5a lots ; A5b caméras perspective / parallèle, cadrage, point de vue, projection ; A5c
  rendu à la demande, capture et lecteur composé par `Scene3D` (méthodes publiques et `fadiMesures3D` inchangées).

## Voie A, lot A4 — initialisation commune (étape 4, 6.12.2026)

- `apps/web/src/lib/moteur-3d/initialisation.ts` : `choisirMoteur` (WebGL2 par défaut ; WebGPU retenu seulement avec
  `navigator.gpu`, un adaptateur, la règle de l'hôte et une vue qui sait le rendre ; sinon repli déclaré) et `creerMoteur`
  (`three/webgpu` chargé à la demande, repli WebGL2 déclaré). Tests `initialisation.test.ts` (7).
- Studio : `choisirMoteur3d` délègue au noyau, règle F.1-01 et moteurs rendus passés en paramètre ; types et textes
  inchangés, TR-EX-056 vert sans modification.
- Atelier : `Scene3D.initialiser` crée son moteur par `creerMoteur` (mêmes paramètres, même `fadiMesures3D.moteur`).
- Vue Planche (Sandbox), mode Planche de l'Atelier et lecteur C2 gardent leur `WebGLRenderer` (lots A6, A7, à part) ; les
  Planches posées en 3D sont dessinées par la scène de l'Atelier 3D (`Scene3D.majPlanches`), donc par son moteur.
- Preuves locales : typecheck, build, `check-module-deps`, tests web (2 691) verts ; tests API sur base non lancés
  (cible DB-3, CI seulement) ; recettes navigateur Atelier et Studio à relever en CI.

## Relevé E08 du 25 décembre 2026 · convergence des consommateurs 3D (voie A, lot A1)

Tenue à jour à chaque lot de la voie A (source : 3D Engine et Compute Engine V3, §9.6 ; ADR-MOTEUR3D-01 et 02). Elle
identifie les migrations sans élargir les étapes approuvées : une migration hors des étapes 2 à 6 demande sa propre
décision. Relevé : `main@fc211bfcc`, 25 décembre 2026 (lot E08), sur les imports réels de chaque fichier.

### Pièces du noyau (`apps/web/src/lib/moteur-3d/`)

| Étape | Lot | Pièce | État sur main |
|---|---|---|---|
| 1 | — | ADR-MOTEUR3D-01, règle `lib/moteur-3d` de `frontieres.json` | Fait (#559) |
| 2 | A2 | `navigation.ts` | Fait (#690) |
| 3 | A3 | `picking.ts`, `ressources-gpu.ts` | Fait (#691) |
| 4 | A4 | `initialisation.ts` : choix du moteur, WebGPU à la demande, repli WebGL2 déclaré ; `webgl2.ts` : création WebGL2 commune | Fait |
| 5 | A5 | `lots.ts`, `cameras.ts`, `lecteur.ts` (`Lecteur3D`) | Fait |
| 6 | A6 | `lecteur-scene.ts` (`LecteurScene3D`), portage du lecteur C2 (ADR-MOTEUR3D-02) | Fait |
| 7 | A10 | `terrain-multiechelle.ts`, `calque-relief.ts` : relief commun à la Planche et à l'Atelier | Fait ; le relief du site n'est pas encore remis aux deux vues (K1-M1, K1-M2, [K1-CLOTURE](K1-CLOTURE.md)) |
| 9 | A12, A16b | `navigation-immersive.ts`, `lecture-immersive.ts` | Fait |
| — | A13 | `profils.ts` : quatre profils de rendu | Fait, extension désactivée au départ |
| 8 | A11 | Service commun des couleurs et légendes d'analyse (`superpositions.ts`) | **Absent de main**, lot E04 |
| — | E03 | Grandes scènes (`niveaux-de-detail.ts`) | **Absent de main**, troisième tête 3D |

### Consommateurs

| Consommateur | Rendu actuel | Pièces du noyau utilisées | État | Reste, avec décision à part |
|---|---|---|---|---|
| Atelier 3D | `atelier/nouveau/vue3d/scene3d.ts` (1 159 l.) | navigation, initialisation, lots, caméras, `Lecteur3D`, relief | **Convergé** | — |
| Atelier, mode Planche | `atelier/nouveau/planche/vue-planche.ts` (1 360 l.) | navigation | **En partie** : crée encore son propre `WebGLRenderer` (ligne 287) | Reste dans le module (ADR-01, point 6) ; passage à `creerMoteurWebGl2` facultatif, sans lot |
| Atelier, Planches posées en 3D | `Scene3D.majPlanches` | celles de l'Atelier 3D | **Convergé** | — |
| Sandbox Planche | `sandbox/planche/vue-planche.ts` (5 028 l.) | navigation, `LecteurScene3D`, WebGL2 commun, ressources GPU, profils, relief | **Convergé** (A7) ; inférences, triade et loupe restent propres à la vue | — |
| Studio 3D | `studio/vue3d/Vue3DStudio.tsx` (1 521 l.), `moteur-3d.ts`, `scene-rendu.ts` | picking, ressources GPU, choix du moteur, WebGL2 commun | **Convergé** sur les primitives (A8) ; rendu incrémental et instanciation gardés | Lecteur générique : à décider |
| Lecteur C2 | `sandbox/planche/lecteur-presentation.tsx` (811 l.) | `LecteurScene3D`, WebGL2 commun, profils | **Convergé** (A6), mouvement réduit compris (A6b) | — |
| Lecteur hors ligne C2 | `sandbox/presentation/lecteur-hors-ligne.tsx` | celles du lecteur C2, qu'il embarque dans le fichier | **Convergé** | Anciennes publications rejouées : lot E10 |
| Visionneuse Planche (WebGL sans three.js) | `sandbox-planche-model/src/visionneuse.ts` (246 l.) | aucune | **Gardée** (décision A9, [fiche](A9-VISIONNEUSE.md)) | — |
| GeoData, carte | MapLibre (`geodata/carte/moteur-maplibre.ts`) | aucune | MapLibre conservé | — |
| GeoData, axonométrie du diagramme | `geodata/panneaux/DiagrammeAxonometrie.tsx` (432 l.) | `LecteurScene3D`, lots, picking, ressources GPU, WebGL2 commun | **Convergé** (GDE-L06) | — |
| Visite virtuelle | `sandbox/planche/visite-immersive.tsx` (369 l.), `designer-visite.tsx` | navigation et lecture immersives | **Convergé** (A12, A16b) | — |

## Matrice de convergence des consommateurs 3D (voie A, lot A1)

Tenue à jour à chaque lot de la voie A (source : 3D Engine et Compute Engine V3, §9.6 ; ADR-MOTEUR3D-01 et 02). Elle
identifie les migrations sans élargir les étapes approuvées : une migration hors des étapes 2 à 6 demande sa propre
décision. Relevé : `main@fc211bfcc`, 25 décembre 2026 (lot E08), sur les imports réels de chaque fichier.

### Pièces du noyau (`apps/web/src/lib/moteur-3d/`)

| Étape | Lot | Pièce | État sur main |
|---|---|---|---|
| 1 | — | ADR-MOTEUR3D-01, règle `lib/moteur-3d` de `frontieres.json` | Fait (#559) |
| 2 | A2 | `navigation.ts` | Fait (#690) |
| 3 | A3 | `picking.ts`, `ressources-gpu.ts` | Fait (#691) |
| 4 | A4 | `initialisation.ts` : choix du moteur, WebGPU à la demande, repli WebGL2 déclaré ; `webgl2.ts` : création WebGL2 commune | Fait |
| 5 | A5 | `lots.ts`, `cameras.ts`, `lecteur.ts` (`Lecteur3D`) | Fait |
| 6 | A6 | `lecteur-scene.ts` (`LecteurScene3D`), portage du lecteur C2 (ADR-MOTEUR3D-02) | Fait |
| 7 | A10 | `terrain-multiechelle.ts`, `calque-relief.ts` : relief commun à la Planche et à l'Atelier | Fait ; le relief du site n'est pas encore remis aux deux vues (K1-M1, K1-M2, [K1-CLOTURE](K1-CLOTURE.md)) |
| 9 | A12, A16b | `navigation-immersive.ts`, `lecture-immersive.ts` | Fait |
| — | A13 | `profils.ts` : quatre profils de rendu | Fait, extension désactivée au départ |
| 8 | A11 | Service commun des couleurs et légendes d'analyse (`superpositions.ts`) | **Absent de main**, lot E04 |
| — | E03 | Grandes scènes (`niveaux-de-detail.ts`) | **Absent de main**, troisième tête 3D |

### Consommateurs

| Consommateur | Rendu actuel | Pièces du noyau utilisées | État | Reste, avec décision à part |
|---|---|---|---|---|
| Atelier 3D | `atelier/nouveau/vue3d/scene3d.ts` (1 159 l.) | navigation, initialisation, lots, caméras, `Lecteur3D`, relief | **Convergé** | — |
| Atelier, mode Planche | `atelier/nouveau/planche/vue-planche.ts` (1 360 l.) | navigation | **En partie** : crée encore son propre `WebGLRenderer` (ligne 287) | Reste dans le module (ADR-01, point 6) ; passage à `creerMoteurWebGl2` facultatif, sans lot |
| Atelier, Planches posées en 3D | `Scene3D.majPlanches` | celles de l'Atelier 3D | **Convergé** | — |
| Sandbox Planche | `sandbox/planche/vue-planche.ts` (5 028 l.) | navigation, `LecteurScene3D`, WebGL2 commun, ressources GPU, profils, relief | **Convergé** (A7) ; inférences, triade et loupe restent propres à la vue | — |
| Studio 3D | `studio/vue3d/Vue3DStudio.tsx` (1 521 l.), `moteur-3d.ts`, `scene-rendu.ts` | picking, ressources GPU, choix du moteur, WebGL2 commun | **Convergé** sur les primitives (A8) ; rendu incrémental et instanciation gardés | Lecteur générique : à décider |
| Lecteur C2 | `sandbox/planche/lecteur-presentation.tsx` (811 l.) | `LecteurScene3D`, WebGL2 commun, profils | **Convergé** (A6), mouvement réduit compris (A6b) | — |
| Lecteur hors ligne C2 | `sandbox/presentation/lecteur-hors-ligne.tsx` | celles du lecteur C2, qu'il embarque dans le fichier | **Convergé** | Anciennes publications rejouées : lot E10 |
| Visionneuse Planche (WebGL sans three.js) | `sandbox-planche-model/src/visionneuse.ts` (246 l.) | aucune | **Gardée** (décision A9, [fiche](A9-VISIONNEUSE.md)) | — |
| GeoData, carte | MapLibre (`geodata/carte/moteur-maplibre.ts`) | aucune | MapLibre conservé | — |
| GeoData, axonométrie du diagramme | `geodata/panneaux/DiagrammeAxonometrie.tsx` (432 l.) | `LecteurScene3D`, lots, picking, ressources GPU, WebGL2 commun | **Convergé** (GDE-L06) | — |
| Visite virtuelle | `sandbox/planche/visite-immersive.tsx` (369 l.), `designer-visite.tsx` | navigation et lecture immersives | **Convergé** (A12, A16b) | — |

### Besoins hors noyau suivis (ADR-MOTEUR3D-02)

| Besoin | Emplacement retenu | Décision à part si |
|---|---|---|
| GLB compressé (meshopt) | Adaptateur Planche | Un chargeur GLB entre au noyau |
| Matières, ciel, ombres, halo, grain | Adaptateur Planche | Profils de rendu (A13) |
| Son par plan | Adaptateur Planche | — |
| Plan de vol, progression | Modèle pur `sandbox-planche-model` | — |
| Lecteur hors ligne | Empaquetage C2 | Le noyau est empaqueté |

## Voie A, lot A0 — ADR-MOTEUR3D-02 acceptée (6.12.2026)

- [ADR-MOTEUR3D-02](../../continuity/decisions/ADR-MOTEUR3D-02.md) acceptée le 6.12 à 22 h 49 (coordinateur, mode auto) : l'étape 6 devient le portage du
  lecteur C2 sur le lecteur générique de l'étape 5 (porte C2 sur A5), avec un adaptateur Planche ; l'étape 5 n'est pas
  élargie ; recette de compatibilité fixée. Aucun code. Fiche : `analyses/missions/voie-a-lot-0-mission.md`.
- Relevé `main@50a866bd` : étapes 2 (#690) et 3 (#691) fusionnées ; étapes 4 à 6 non engagées.

## Mission Dot, lot 07 (PR #744, 6.12.2026)

- `verifierPreuveAnalytique` (geodata-model) refuse sans exception une entrée non typée, incomplète, de nature inconnue ou à preuve mal formée ; zéro reste distinct de l'absence. Tests geodata-model 438 verts sur la branche reportée sur `main@a13d87b`.
- Inventaire de qualification des 36 gabarits versé dans `QUALIFICATION-36-GABARITS.md` (texte de Dot, #692) : inventaire seulement, aucun gabarit déclaré qualifié par cette PR.

## Étape 2 — Navigation partagée, proposée

Baseline `main@3527869`. Les deux copies JavaScript/TypeScript de la navigation ont été comparées à l’octet avant extraction.
Atelier et Sandbox consomment `apps/web/src/lib/moteur-3d/navigation.ts`. Le type est défini dans ce module pur et réexporté
par les entrées UI existantes. Les valeurs par défaut et préférences restent dans leurs hôtes. Le garde Sandbox autorise
ce seul fichier en plus des bibliothèques déjà admises. CAD-07 vérifie C10 à son nouvel emplacement. Les recettes navigateur hôtes et P.118 restent à vérifier en CI.

## Faits vérifiés

- `apps/web/src/modules/atelier/nouveau/navigation.ts` et `apps/web/src/modules/sandbox/navigation.ts` sont identiques
  (100 lignes, `diff` vide sur `main@0510cf7`).
- `three` figure dans `paquetsInterdits` de la règle « modèle pur » (`scripts/frontieres.json`).
- `window.fadiMesures3D` est lu 62 fois dans 5 recettes (`apps/web/e2e/atelier-nouveau.mjs`, `atelier-canevas.mjs`,
  `atelier-complements.mjs`, `parcours-scenario.mjs`, `planche-lot-7.mjs`).
- Règle `lib/moteur-3d` ajoutée à `frontieres.json` et couverte par `scripts/check-frontieres.test.mjs` (preuves dans la PR).

## Points ouverts

- PR #559 fusionnée le 3 décembre 2026 à 17:44 UTC (merge 3423fc05). Déploiement préprod non vérifié.
- Étapes 2 à 6 non engagées.

## Liens de suivi

- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- Branche de tâche : `docs/558-noyau-3d-adr`
- Pull Request : [#559](https://github.com/RachEma-ux/Fadi/pull/559) (étape 1).

## Préconditions de clôture

- Six étapes fusionnées avec CI verte, acceptées par le maître d'ouvrage.
- Documentation et `HANDOFF.md` mis à jour.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).

Baseline de préparation : `main@a3504a08`. Issue #682 créée ; spécification, complément moteur et mandat soumis en PR documentaire. Aucun code applicatif ni test exécuté pour ce lot. L'implémentation n'est pas livrée. Confirmer HEAD/CI et approbations avant reprise.

### Étape 3 — Désignation et ressources GPU

La navigation de l’étape 2 est intégrée dans main par #690 (ca2b60fd). L’étape 3 déplace la table triangle–objet et les fonctions GPU avec leurs tests dans `lib/moteur-3d`. Studio garde sa scène incrémentale et appelle les mêmes fonctions. La matrice EX-101 suit les deux primitives à leur nouvel emplacement. Le suivi de la CI et la recette navigateur restent associés à la PR de l’étape 3.

## Incrément 2D des zones GeoData

Implémenté sur branche de travail : aperçu du contour depuis Études, avec référence de zone et révision. Contour P.118 vérifié sur base jetable. Transfert Studio en attente. Voir [l’audit 8.0](AUDIT-8-0.md).

Tests synthétiques du contrat et du tracé : 4 réussis avec Vitest.

Vérifié : recette Chromium P.118 à 390 × 844 sur PostGIS local et sans WebGL, avec la commande du rapport AUDIT-8-0.md. Typecheck et build réussis.

CE-01 : proposition de résolution pour zone, composition, analyse, rendu et export documentée pour revue. L’historique des zones reste à arbitrer.

Point Mission Dot du 5 décembre : audit initial et matrice sur main 3527869, [preuves et limites](MISSION-DOT-FADI.md). Aucun lot d’implémentation n’est déclaré livré par ce document.

## Mission Dot, lot 09 (6.12.2026)

- Qualification du réemploi solaire F17 pour Studio versée dans `QUALIFICATION-09-SOLEIL-F17.md` (texte de Dot, #692) : garder l'instant UTC dans le résultat, le fuseau ne sert qu'à présenter l'heure locale. Aucun code Studio, Planche ni export modifié.
- Recette `recette-09-soleil-utc.mts` (SHA-256 215cfec5… vérifié) : 5/5 sous `TZ=UTC` et 5/5 sous `TZ=Africa/Casablanca`, rejouée sur la branche reportée sur `main@3b6d779`.
- Retour définitif du Maroc à GMT le 20.09.2026 (décret 2.26.530, tzdata IANA 2026c) : 6ᵉ cas Node et recette Chromium en CI `apps/web/e2e/moteur3d-soleil-casablanca.mjs` : l'application suit le tzdata du navigateur (décalage = `Intl` à chaque instant), +60 le 19.09, instant UTC conservé, aucune date de changement affirmée. Le Chromium 141 de la CI (base antérieure à 2026c) garde +60 le 21.09 ; la première version de la recette, qui affirmait 0, était rouge (#747, run 47700741631).

## Checkpoint F17 — temps légal de Planche

- Candidat local à valider, ni fusion ni mise en ligne attestée : [contrat d’autorité serveur](F17-FUSEAU-SERVEUR.md). Le lecteur et son Worker utilisent la même table versionnée ; un temps légal indéterminé n’est jamais remplacé par l’heure solaire.
- Contrôles locaux : 75 tests ciblés sur 9 suites, TypeScript Web/API/modèle. Chromium non joué sur ce banc : le lanceur système retourne 127, son binaire étant absent.
- Suite : jouer `node apps/web/e2e/moteur3d-fuseau-serveur.mjs` sur le banc CI avec l’API de l’image candidate, consigner les données réelles du navigateur et du Node serveur, puis appliquer le contrôle E‑19. Ne pas épingler ni déployer une image sans vérification du canari.

- 7.12.2026 : F17 fuseau serveur, changements d'heure signalés avec leur motif (diagramme, course, période, ombre, étude) ; témoin Chromium dans planche-etude-solaire.mjs. Détail : F17-FUSEAU-SERVEUR.md.
- 22.12.2026 : lot reposé sur ccf1c558f + DC-0, avec O47 (fuseaux ambigus) et O48 (azimut à un pôle). Chromium joué en local : heure légale, étude solaire, moteur 3D, emplacement, ensoleillement, irradiation, ombres, scènes et Studio 05, tous verts ; CI non jouée.
