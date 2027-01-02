# Noyau 3D partagé (moteur-3d) — Reprise de session

Mis à jour : 2027-01-02 (UTC).

## Ombres d'un lien de consultation (EXT-287) · reprise (01.01.2027)

- Deux commits après E95 : l'écran du lien (`consultation/PanneauOmbresLien.tsx`, règles dans `ombres-lien.ts`), puis le sol
  (`materiauSolOmbre`, `vue-planche.ts`). Prochaine action : relecture, puis petite PR après celle d'E95. Essai serveur avec base : CI.

## Témoin P.118 de bout en bout (E95) · reprise (01.01.2027)

- Recette `apps/web/e2e/p118-transversal.mjs`, tranche `planche-b`, 70 s en local. Douze cases jugées : 2 acceptées, 10 refusées avec motifs
  ([tableau](../../planche/analyses/LOD-2-backlog.md)). Prochaine action : relecture, puis fusion après #972 avec les critères 4 et 10 et les
  surfaces lisses. Lever une case demande d'abord la donnée ou la reprise que son motif nomme, puis la mise à jour du verdict attendu.

## Critères 4 et 10 · reprise (01.01.2027)

- Lot local sur la tête de #971. Budgets approuvés ([DESSIN-P118](ce-07/DESSIN-P118.md)), comptes contrôlés en CI. Prochaine action :
  relecture, puis fusion après #972. Cocher 4 et 10 une fois ce lot sur main ; 6, 13, 14 et 16 sont cochés depuis #971.
- L'essai du fil d'aperçu contrôle maintenant ses imports : `node:zlib` seulement.

## Moteur 3D, PR unique · reprise (01.01.2027)

- PR #971 (`claude/project-thread-1sgn9b-3d-unique`), posée sur #969 et réunie avec #966, migration 0162. Contenu : E98, K1, G21, baies de
  l'Atelier, E04, E07, X-397, X-360, E93, PLA-511, PLA-512, et la tangence des arcs 2 et 3 points dans un groupe ouvert.
- Les dessins de l'Atelier passent à la version de calcul 2 : vues et feuilles déjà produites sont dites « à mettre à jour » une fois.
- Prochaine action : CI verte (DB-3 comprise), puis fusion. Les imports IFC suivent dans une PR à part.

## Compute Engine, première tête · reprise (01.01.2027)

- PR #969 (`claude/project-thread-1sgn9b-compute-a`) remplace #967 ; remise et avis dans `analyses/livraisons/compute-a/`.
- Prochaine action : CI verte (DB-3 comprise), puis fusion ; la seconde tête Compute suit dans une PR à part. Lots écartés de cette tête : liste dans la remise.

## E19–E23 · Feuilles, catalogue et diagrammes GeoData

Repose de `6600743d1..5ce6aeedc` sur `4e17ee9b3`, avec la coupure réseau E30. Rejouer les tests de morphologie et de repères, les exports et les recettes du catalogue et du diagramme. Le scénario des producteurs de bâti se joue sur la cible DB-3 en CI. [Mandat](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8087862717)

## LIV-021 · Impact sur le relief et admission du semis (26.12.2026)

La [mission LIV-021](../../../analyses/missions/voie-c-liv-021-mission.md) reprend Dot 10 sur la base `86129c8e13`. Rejouer la [recette de superposition](RECETTE-10-TERRAIN-SUPERPOSITION.md) après intégration des deux index. Pour un raccord ultérieur, capturer la référence au départ et comparer la réponse au modèle courant avant toute sélection. Vérifier le semis avant de créer un terrain paramétrique. Un refus conserve la référence source. Le pilotage des hôtes et leur interface restent hors du lot.

[Complément demandé en contre-revue](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8080675038) · Même clé XY au micromètre en admission et dans `terrain.creer`. Le témoin rejoue le refus et la création native. La clé de révision de la Planche inclut l’identité du dessin.

## E25 · Version du calcul des documents (26.12.2026)

Avant de changer le calcul, rejouer [les témoins des documents](../../../packages/atelier-model/src/documents/version-calcul.test.ts) et les recettes Chromium `atelier-documents-hors-fil` et `geodata-champ-hors-fil`. Pour une prochaine version IFC, vérifier aussi le typage de la comparaison des versions dans `atelier-documents.ts`. La validation API sur base reste réservée à DB-3 en CI.

## Deuxième tête 3D · reprise (25.12.2026)

- PR #956 (`06a944420`, posée sur #954) : cinq lots relus, aucune migration ; bundle, corps et avis dans `analyses/livraisons/tete-2-3d/`.
- Prochaine action : CI verte (dont `atelier-exact.test.ts` en DB-3), puis fusion ; la cote de rayon (`a69f84c97`) suit dans la troisième tête 3D.

## CE-06 · reprise (25.12.2026)

- REGISTRE-CACHES.md tient la ligne du cache de l'empreinte du dérivé de terrain (suites Studio 06, #940). Rien d'autre à reprendre ici.

## GDE-L04 · reprise (21.12.2026)

- Pile GDE linéaire refondue : L05-R4 (C) et L04-R4, raccord L05, L08-R4 (G2) posés ; témoins de l'ancienne recette `.mjs` reportés en DB-3. Reste : L09-R3 (réserve serveur visible/opacité), L04-R5. [Fiche](GDE-L04-GABARITS.md)

## Point de reprise

- K1-R (22.12.2026) : producteur et lecteur K1 raccordés (`raccord-k1.ts`, `lecture-k1.ts`), site du document comparé à celui du dessin avant toute pose, relief partiel admis. Reste K1-M3 (points de contrôle) et une position déclarée dans l'Atelier, sans laquelle la section « Terrain du site » n'y est plus montrée. Voir `K1-CLOTURE.md`.
- K1 (20.12.2026) : fiche de clôture du contrat GeoData → Atelier / Planche `K1-CLOTURE.md` et garde `scripts/validation/k1-cloture.test.mjs` (raccordée à test:scripts). Aucun changement de produit.
- B4-c (20.12.2026) : cycle global B4 clos côté navigateur et paquets (aucun code changé) ; prochaine action : constater DB-3 en CI (`--db3-actif`) et rejouer `p2-noyau-exact.mjs` et `studio-exact.mjs` sur la tête intégrée.
- A9 (20.12.2026) : décision « garder » la visionneuse Planche autonome, fiche `A9-VISIONNEUSE.md` et garde `visionneuse-a9.test.ts`. Réexamen si matières/GLB demandés, si three retrouve WebGL 1, ou si le plafond de 20 480 octets est dépassé.
- Chantier : moteur-3d
- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- PR #559 (étape 1) fusionnée ; issue #558 ouverte. Nouvelle issue #682 pour Geospatial Diagram Engine ; vérifier la PR documentaire et les autres branches en cours.
- Dernier commit vérifié : à relever en début de session ; ne pas réutiliser un SHA périmé.

## Lot E08 · critères relevés un à un (25.12.2026)

- Commencer par le [relevé](CRITERES-ACCEPTATION.md) (11 critères prouvés, 7 incomplets sur `main@fc211bfcc`), puis la matrice de
  convergence de [STATUS](STATUS.md) et la matrice GDE de l'[audit](AUDIT-8-0.md).
- Prochaine action : après la fusion des PR #955 et #956 puis de la troisième tête 3D, rejouer les lignes qu'elles touchent et ne
  cocher qu'avec la recette verte.

## Checkpoint stock A7, A8, A13, A16a et A17 (22.12.2026)

- Branche `claude/project-thread-6w26s6`, posée sur les sections pliées en anglais (`ccf1c558f`, elle-même sur le groupe B
  `0022fc346`) ; conflits réglés, en-tête commun des panneaux repris. Fusion d'essai avec Position (#915) sans conflit.
- Relecture du 22.12 : pastille du profil touchable au téléphone, étages éclatés compris ; un style choisi sous un profil
  ramène à Technique et le dit ; une présentation montrée dans un projet ne dit plus « Moi seul » (`dansProjet`).
- Prochaine action : CI, dont DB-3 (`sandbox-presentations`), puis reste de la mission #682 (lots 03, 11, 12, 13, 16, 17).

## Checkpoint Compute Engine · stock B8, B9, B3-b et B5-b (22.12.2026, heure suisse 16:50)

- Branche `claude/project-thread-md3w9j`, au-dessus du groupe B (#914), un commit par lot : B9, B8.0, B8.1, B8.2c à B8.2e, B8.3, B3-b, B8.4, B8.2f, B5-b (0101, 0102), index 0105. PR ouverte par le fil d'intégration.
- Abandonné : mémoire de mesures B8.4b, remplacée par `lectureDalles` du lot « la vue ne refait que les objets changés » ; banc rejoué le 1.1.2027, [résultat au §10](ce-08/B8-CADRAGE.md).
- B8.2b livré : l'émission C5 se régénère dans les processus séparés de `executerAPart`, entre deux transactions courtes. B8.3b abandonné, couvert par la lecture des fichiers à part.
- Volet Documents : sections pliées avec résumé, « Réessayer » relance le calcul sur place, empreinte sous « Références techniques ».
- Prochaine action : relecture, puis PR d'intégration (la CI joue les suites DB-3, dont `sandbox-planches-c5-hors-fil.db3.test.ts`). [Fiche B8](ce-08/B8-CADRAGE.md), [fiche B5-b](ce-05/B5B-FILES-STUDIO-COURRIELS.md), [fiche B3-b](ce-03/B3B-SCAN-ENVELOPPE.md)

## Checkpoint GDE-L13a · démonstrateur P.118 (21.12.2026)

- Rejouer depuis la racine, sur base jetable migrée avec l'API locale : `FADI_RECETTE_JETABLE=oui GEODATA_AMORCAGE=1 BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=/tmp/gde-p118 node apps/web/e2e/gde-p118.mjs`. Rapport dans `OUT`.
- GDE-L13b (22.12.2026) : L06 à L09, L10b et L11 écrits pour P.118, joués sur base locale par l'intégration (9 vérifiés, 6 partiels, 0 échec ; la CI fait foi) ; L06, L07 et L11 sur une révision analytique adossée à L02 ; ce qui ne peut être prouvé est nommé « non évalué » (lot partiel). [Fiche](GDE-L13b-P118.md)
- GDE-L13, fin (22.12.2026) : mesures sans seuil, robustesse, récit enregistré, partiels levés ; sections du récit et légende pliées par défaut, récit gardé quand la preuve est à refaire, L07 et L10b vérifiés, L06 en lot à part ; [fiche](GDE-L13-FIN-P118.md).
- GDE-L06 (22.12.2026) : vue 3D préparée depuis l'écran, une seule carte de référence par diagramme ; restent partiels L08 et L09, donnée absente ; [fiche](GDE-L06-VUE-3D-ECRAN.md).
- Prochaine action : recette verte en CI, puis acceptation du démonstrateur.

## Checkpoint A14.3 · schémas appelés par un paquet (21.12.2026)

- Patch sur `claude/project-thread-6oy8qh-f18-angles@7990a7cc` (protocole 1.15). Reporté sur `claude/project-thread-1sgn9b-f18-angles`
  après le report de main (protocole 1.15 gardé, deux ajouts de `DEMANDES_EXTENSION`).
- Prochaine action : CI de la PR groupée F18.6 + A14.3, puis fusion. [Fiche](../../../analyses/missions/voie-a-lot-14-mission.md)

## Checkpoint GDE-L09.0 (20.12.2026)

## Checkpoint GDE-L05 · exports du diagramme (21.12.2026)

- Base GDE `4b94e4c7`. Fichiers partagés en commits séparés : `index.ts` du modèle, migration 0078 et `schema-ecart.test.ts`, `diagrammes.ts` et `consultation.ts` (extractions), `index.ts` des routes, `en.json`, `ci.yml`.
- Rejouer T07 depuis `apps/web` : `CHROMIUM_PATH=/usr/bin/chromium OUT=/tmp/gde-l05 node e2e/geodata-gde-exports.mjs` ; T04 = suite DB-3 `apps/api/src/routes/geodata-diagrammes-exports.test.ts` (scénarios dans `geodata-diagrammes-exports.scenarios.ts`), jouée par le job API DB-3 de la CI.
- GDE-L05-R3 (relecture favorable, P2) : calcul hors transaction et débit par compte, purge des exports expirés, calques DXF uniques ; T04 complété, à jouer par l'intégration.
- GDE-L05-R4 sur `b0d49d53`. T07 vérifié en français et en anglais avec retrait du reçu et nouvelle vérification. Les feuilles L04 sont refusées au verdict et à la remise. Conserver ce refus tant que le plan composé ne restitue pas l’orientation, la position de la légende et les courbes. Rejouer T04 en DB-3, notamment les filtres et les deux portées des trois formats. [Fiche](GDE-L05-EXPORTS.md)
- Prochaine action : gabarits L04 branchés sur `composerPlanDiagramme` quand L04 sera intégré. [Fiche](GDE-L05-EXPORTS.md)

## Checkpoint GDE-L04b · repli SVG du fond 2D sans WebGL (21.12.2026)

- Base GDE L04 `ae0d5613`, livré en patch, option A. Sans WebGL, `Dessin` rend `FondDiagrammeSvg` (lecture `GET /diagrammes/fond`) et ne charge jamais MapLibre ; raster, volume et relief sont déclarés « non évalués ». [Fiche](GDE-L04b-REPLI-SVG.md)
- L04b-R (21.12.2026, base `a5deb7f1`) : filtre du calque appliqué par le serveur avant la borne ; calque refusé déclaré `refuse` à sa place, sans révéler son existence ni faire tomber la demande.
- Prochaine action : jouer en intégration la suite DB-3 `geodata-diagrammes.test.ts` (scénario GDE-L04b) et la recette `geodata-gde-sans-webgl.mjs`, non jouées ici ; relever l'écart si la maquette L04 est retrouvée.

## Checkpoint GDE-d · L06, aperçu axonométrique (20.12.2026)

- Branche locale `claude/project-thread-gde-l09-0` sur `main@465f026c`, livrée en `git format-patch`. Documentaire et garde : `GDE-L09-0-SOURCES.md`, `GDE-L09-0-SOURCES.tsv`, `scripts/validation/gde-l09-0-sources.test.mjs`, ligne `test:scripts`.
- Prochaine action : L09 (après L04) active d'abord les familles raccordées (situation, topographie, ensoleillement et ombres, superposition). Les modules G1 non raccordés demandent une route avant toute activation.

## Checkpoint A15.1 et A15.2 · consultation spatiale des agents (20.12.2026)

- Branche locale `claude/project-thread-a15-2`, empilée sur A15.1 puis A15.0, livrée en `git format-patch` ; même PR A15 que les deux lots précédents.
- A15.2 : `packages/atelier-model/src/studio/agents/emprises.ts` (`emprisesStudioPourAgent`, pur), outil `studio_emprises` dans `mcp.ts` (permission `lire-variante`, liste `objets` contrôlée), gestionnaire dans `apps/api/src/lib/studio-agents.ts`, tests `emprises.test.ts` et deux cas dans `routes/studio-agents.test.ts`, ligne de cartographie et section A15.2 de la fiche.
- Manques encore ouverts : M2 (pas d'outil de simulation, D3), M3 (aperçu image), M5 (noyau 3D côté navigateur) ; ouvertures, surfaces, subdivisions, graphismes, occurrences sans emprise côté agent faute de fonction livrée.
- Prochaine action : revue et PR A15 (A15.0 à A15.2), puis recettes Chromium des agents en CI.

## Checkpoint A15.0 · Agent spatial IA (20.12.2026)

- Branche locale `claude/project-thread-a15-0` sur `main@497478f6`, livrée en `git format-patch`. Documentaire et garde seulement : `A15-AGENT-SPATIAL.md`, `A15-CARTOGRAPHIE.tsv`, `scripts/validation/a15-cartographie.test.mjs`, ligne `test:scripts` de `package.json` (à fusionner avec celle de V01 si V01 passe avant).
- Prochaine action : décisions D1 à D4 de la fiche, puis A15.1 (premier outil de consultation spatiale).

## Checkpoint GDE-d · L06, aperçu axonométrique (20.12.2026)

- Base GDE `e83d2ac1`, après L01-R2 et L02-R. Le fragment L06 de `DiagrammeEtude.tsx` et `diagramme-etude.css` précède L03/L04 dans les fichiers communs. Les traductions sont livrées séparément. [Ordre d’application](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7896433128)
- L’aperçu consomme une lecture de la révision exacte et des géométries déjà attestées dans le repère local. Le volet conserve le plan courant quand le repère, la source ou WebGL2 sont indisponibles. Le raccord au producteur attend la qualification et l’intégration de K1-R. Une trace SVG ou une tuile ne fournit aucune cote Z.
- Rejouer depuis `apps/web` avec `CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-axonometrie.mjs`. La recette passe par l’hôte Études avec un témoin synthétique et joue le repli, la révocation et la libération sur le SHA appliqué. L’intégration conserve le verdict du cycle complet. L07 réutilise ces calques et leur rang pour l’espacement de présentation.

## Checkpoint G17, diagramme multicouche des Études (20.12.2026)

- Branche `claude/project-thread-jhk8tw-g17` sur `main@4b1a53b2` : reprise du stock 682 sans réécriture (cadres `f70fb720f`, SVG monocouche `3c2b8eef4`, pilote `0b75015e4`, `fa31f9e75`), puis diagramme multicouche G17 (Codex G2, remise #825 7887423083, arbre `a7b51a68` vérifié).
- Contrôles d'intégration : suite sur base `geodata-export-svg.test.ts` (CI), à la place de la recette HTTP que rien ne lançait, analyse de secrets et continuité en local.
- Prochaine action : PR au signal du fil de la file ; G18 et la réouverture historique sont différés.

## Checkpoint CE-04 · Client OCCT navigateur (20.12.2026)

- Branche locale `codex/voie-b-lot-4-tranche-2` sur `94b483c0`, commit de code testé `d62a4de3`. Le transport OCCT est partagé par deux instances indépendantes. Les façades conservent le STEP Atelier et le suivi Studio, ainsi que leurs politiques de reprise.
- Prochaine action de coordination. Quittance du patch et exécution de la CI, dont DB-3. Les recettes locales et la comparaison des six délais sont consignées dans la fiche. [Fiche B4 et preuves](../../../analyses/missions/voie-b-lot-4-mission.md#exécution-et-preuves-de-la-tranche-2) · [Quittance d’intégration](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877498590)

## Checkpoint CE-04 · Worker OCCT navigateur (19.12.2026)

- Branche `codex/voie-b-lot-4` depuis `main@b1c09375`, [fiche de mission](../../../analyses/missions/voie-b-lot-4-mission.md). Tranche du Worker commun avec points d’entrée préservés. Le [relevé de la fiche](../../../analyses/missions/voie-b-lot-4-mission.md#contrôles-de-la-tranche) conserve les preuves des deux adaptateurs, les recettes et le rejeu des neuf tests de durée sur main. Patch intégré sur la branche Claude. [Quittance d’intégration](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877498590) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251)

## Checkpoint CE-04, Voie B (7.12.2026)

- PR #756 (B2 + B3) fusionnée le 7.12 (`849aeda5`). B4 rebasée sur ce main, seule dans sa PR (décision du coordinateur : pas de regroupement avec B2 + B3).
- B4a : cycle de vie des moteurs (C05) dans `apps/web/src/lib/calcul/gestionnaire-ressources.ts`, catalogue injecté par l'hôte ; Studio garde `GestionnaireRessources` (même constructeur). B4b : `lib/calcul/manifold.ts`, chargement unique de manifold-3d et booléens génériques composés par les deux Planches.
- Dernière preuve : typecheck, tests web (286 fichiers, 2047 verts), `check-module-deps` verts en local sur `main@849aeda5` + B4.
- Prochaine action : CI verte et relecture, fusion par la veille ; puis B5 (dans #753), OCCT option B en une PR, B6a + b. Aucun gain de performance revendiqué avant B0d.

## Checkpoint relevés B0f et F17.0 (6.12.2026)

- Branche `claude/project-thread-38ykf3-docs` : B0f (couverture C01-C48), F17.0 (audit du socle solaire, livré par #680), relevés Planche C2.D8 et F08/F09 (`docs/planche/analyses/`). Documentation seule.
- PR #757 (avec le relevé de la série 18, `docs/planche/analyses/RELEVE-SERIE-18.md`) ; aucune suite de code engagée par ces relevés.
- 7.12, revue croisée Codex A (#692 7476198144) : preuve d'annulation F17 attribuée au seul job Chromium historique de #680 (les tests client n'annulent pas), résultat de #747 sur main ajouté (garde B9 maintenue), F10.C2 daté (#749 fusionnée `9755fa75`), portée des preuves C2.D8 et témoin C28 (`scenes-liste.test.ts`) précisés. Exception de rangement : l'audit F17.0 reste dans ce chantier parce qu'il conditionne B9 (consommateurs GeoData, Studio et Planche) ; les autres relevés Planche restent sous `docs/planche/analyses/`.

## Checkpoint CE-02 / CE-03, Voie B (7.12.2026) — fusionné (#756)

- PR #748 (B0a à B0c) et #752 (B0e, B1, ADR-COMPUTE-01 acceptée) fusionnées ; main `a8edb7f0`. PR #751 (robustesse PostgreSQL) fusionnée ; #753 (X1, exports) en file.
- Branche `claude/project-thread-ri1z3y` repartie de `main@a8edb7f0` : B2 (ordonnanceur, empreintes, transferts, enveloppe des messages, hôte de Worker et cœur du groupe de Workers déplacés dans `apps/web/src/lib/calcul/`, relais `export *` aux anciens chemins Studio, câblage Studio injecté) et B3 (protocole côté Worker dans `lib/calcul`, pilote Sandbox « Réduire le maillage » sur l'hôte commun).
- Dernière preuve : typecheck, tests web, build, `check-module-deps` et recettes `planche-reduire-maillage`, `planche-objets-lourds`, `planche-lots-4-6`, `planche-volume-compose` verts en local sur la pile.
- Prochaine action : CI verte et relecture Codex, fusion par la veille ; puis B4 (gestionnaire de ressources C05, Manifold partagé), B5 après #753, OCCT option B en deux PR. Aucun gain de performance revendiqué avant B0d.

## Checkpoint CE-06, Voie B · B6a/B6b (20.12.2026)

- Branche `codex/voie-b-lot-6ab` depuis `f1c5e890`. Contrat neutre dans `apps/web/src/lib/calcul/cle-calcul.ts`, registre et test d’inventaire. Code contrôlé `bb83daa1`. Reprendre le verdict de la fiche, la quittance du patch commun et la preuve CI DB-3. [Fiche B6](../../../analyses/missions/voie-b-lot-6-mission.md) · [Visa B6a/B6b](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805)
- Suite B6d au visa existant. Coordonner le propriétaire de `exports.ts` avant intervention. Le protocole B0e manuel est suivi séparément. B6e demeure documentaire. [Visa B6a/B6b](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878805805)

## Checkpoint CE-06, Voie B — B6c (7.12.2026)

- La catégorie [`studio-jobs`](ce-06/REGISTRE-CACHES.md#studio-jobs--b6c) est inscrite au registre dans `codex/voie-b-lot-6c`. Rapprocher l'entrée du §2 de B6b à son intégration.
- Prochaine action : valider la conservation des jobs protégés dans la CI DB-3 et respecter l'ordre de file après B5 [#753](https://github.com/RachEma-ux/Fadi/pull/753). Le déploiement conserve la catégorie désactivée sans durée administrateur. [Visa et ordre de file](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475555928)

## Checkpoint CE-06, Voie B — B6e (7.12.2026)

- La [fiche de décision B6e](ce-06/B6E-ARTEFACTS-OBJET.md) a été intégrée par [#805](https://github.com/RachEma-ux/Fadi/pull/805) avec la version initiale de B6c. [Visa documentaire](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475555928) · [Regroupement](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7481937437)
- B0e est joué en préproduction : [série du 1.1.2027](ce-00/B0E-PREPROD-2027-01-01.md), avec ce qui reste à mesurer. Reprendre la preuve sur volume B6d de `358043cd`. Qualifier la restauration conjointe PostgreSQL/S3 sur des cibles isolées autorisées. Faire viser dans #825 le support retenu pour chaque famille et ses règles de droits et de purge. [Protocole B0e](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879711334) · [Remise intégrée B6d](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7880865444) · [Coordination](https://github.com/RachEma-ux/Fadi/issues/825)

## Checkpoint CE-00 / CE-07, Voie B · Report B7a (20.12.2026)

- Base Compute `38e50f48`, pièces reprises de `-b0d@3a9aa452`. Les [protocoles B7a](ce-07/B7A-PROTOCOLE-P118.md), [traces de répétabilité](ce-07/B7A-ETAPE-3-REPETABILITE.md) et la [référence B0d](ce-00/B0D-MESURES-REFERENCE.md) gardent le SHA du produit mesuré. [Intégration des mesures](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874514050) · [Visa du report](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7882399142)
- La recette fonctionnelle Studio P.118 a réussi 53 contrôles sur 53 sur `0c9a2c4a`, et les 20 tests ciblés passent. Le corpus autorisé est `p118-exemple-complet`. Une nouvelle série de mesures requiert une comparaison visée. Les suites API sur base attestée restent en CI DB-3. [Visa du report](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7882399142)

## Checkpoint revue Codex A de #754 (7.12.2026)

- Repli silencieux de `WebGPURenderer` déclaré WebGL2 dans `initialisation.ts`, gardé sans libération (revue de Dot :
  la libération perdait le contexte sans GPU) ; adaptateur demandé avant de toucher le canevas ; recette
  `moteur-3d-sans-gpu.mjs` (CI, tranche atelier) ; bascule WebGPU / WebGL2 de `Vue3D` réparée (générations de scène) ; preuves 24 (banc synthétique du lot 0)
  et 308 (P.118 complet) séparées dans STATUS et ADR-MOTEUR3D-02.
- Seconde revue de Codex A : canevas neuf par génération de scène, abandon avant de toucher le canevas
  (`MoteurAbandonne`), sonde d'adaptateur en « compatibility », recette par génération.
- Prochaine action : CI verte de #754, fusion par la veille ; puis une seule PR A6 + A8 (A8 réattribué au fil Claude
  voie A le 7.12, #692 7471231952 ; branches locales `voie-a-a6-local`, `voie-a-a8-local`) ; A9 : visionneuse autonome de la Planche (`visionneuse.ts`, hors ligne) conservée (décision du coordinateur, 7.12).

## Checkpoint voie A, lot A5c (6.12.2026)

- `Lecteur3D` dans `lib/moteur-3d/lecteur.ts`, composé par `Scene3D` ; 5 recettes `fadiMesures3D` vertes en local.
- Prochaine action : PR de la voie A (A0, A1, A4, A5a-c) au signal de la veille ; après fusion, A6 (adaptateur Planche
  du lecteur C2, recette de compatibilité d'ADR-MOTEUR3D-02).

## Checkpoint voie A, lot A5b (6.12.2026)

- Caméras du lecteur dans `lib/moteur-3d/cameras.ts` ; Atelier branché ; 3 recettes Atelier vertes en local.
- Prochaine action : A5c (rendu à la demande, capture PNG, classe lecteur composée par `Scene3D`).

## Checkpoint voie A, lot A5a (6.12.2026)

- Lots groupés extraits dans `lib/moteur-3d/lots.ts` ; Atelier branché ; P.118 : 308 appels, 69 128 triangles, identiques.
- Mesure locale : copier `atelier-nouveau.mjs` en y affichant `fadiMesures3D.appels` (base jetable, voir la mémoire du projet).
- Prochaine action : A5b (caméras et cadrage), puis A5c.

## Checkpoint voie A, lot A4 (6.12.2026)

- Étape 4 : `lib/moteur-3d/initialisation.ts` + tests ; Studio `moteur-3d.ts` et Atelier `scene3d.ts` branchés dessus.
- Dernière preuve : typecheck, build, frontières et tests web verts en local ; recettes navigateur à relever en CI.
- Prochaine action : PR (A0, A1, A4) au signal de la veille, puis fiche et réalisation de A5 (lecteur générique).

## Checkpoint voie A, lot A1 (6.12.2026)

- Matrice de convergence versée dans `STATUS.md` (pièces du noyau par étape, consommateurs, besoins hors noyau).
- Règle : la mettre à jour dans chaque PR de la voie A (ligne « État » de l'étape, pièces utilisées par consommateur).
- Prochaine action : lot A4 (initialisation WebGL2 / WebGPU commune : Atelier `initialiser`, Studio `moteur-3d.ts`).

## Checkpoint voie A, lot A0 (6.12.2026)

- Fil Claude « Reprendre la voie A du moteur 3D », branche `claude/project-thread-506oj1` (A0 et A1 dans une PR, commits séparés).
- ADR-MOTEUR3D-02 acceptée par le coordinateur (mode auto) le 6.12 à 22 h 49 ; A6b (mouvement réduit) déjà fait par Dot (item 104), non refait. `codex/voie-a-lot-0` abandonnée.
- Prochaine action : A1 (matrice de convergence), puis fiche et réalisation de A4 (initialisation WebGL2 / WebGPU), A2 et A3 étant déjà fusionnés.

## Checkpoint Mission Dot 07 (6.12.2026)

- Branche `claude/project-thread-38ykf3-m07`, [PR #744](https://github.com/RachEma-ux/Fadi/pull/744) : garde analytique GeoData et inventaire des 36 gabarits.
- Dernière preuve : tests geodata-model 438 verts, typecheck vert, frontières conformes (branche reportée sur main).
- Fusionnée le 6.12.2026 (3b6d779) ; les lots Mission Dot suivants (09, 11, 12-13, 14, 17) partent un à un.

## Dernier état vérifié

- ADR-MOTEUR3D-01 « Accepté » le 3 décembre par le maître d’ouvrage ; règle `lib/moteur-3d` dans `frontieres.json` ; dossier `lib/moteur-3d/` pas encore créé
  (il naît à l'étape 2 avec son premier fichier).

## Prochaine action

- La [PR #559](https://github.com/RachEma-ux/Fadi/pull/559) est fusionnée ; vérifier CI et préprod avant toute conclusion de livraison.
- Après fusion de l’étape 1 et accord distinct sur l’étape 2 : déplacer `navigation.ts` dans `apps/web/src/lib/moteur-3d/`, supprimer
  les deux copies, rejouer les tests de navigation et les recettes Atelier / Planche.

Point étape 2 : branche `feat/558-navigation-partagee`, baseline `3527869`. Rejouer les recettes Atelier et Planche
sur le SHA de la PR et contrôler le chargement initial. L’étape 3 garde sa PR et son jalon propres, avec picking/GPU Studio.

## Tests et preuves

- `node scripts/check-module-deps.mjs`, `node --test scripts/check-frontieres.test.mjs`, `node scripts/check-continuity.mjs`.

## Risques et blocages

- Étape 5 (lecteur de scène) touche le cœur de la 3D de l'Atelier : comportement et mesures inchangés exigés.
- Le noyau importé hors d'un fichier chargé à la demande ferait entrer three.js dans le paquet principal.

## Arrêt sûr

- Aucune mutation de production sans autorisation. Vérifier le HEAD Git et les tests avant chaque reprise.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).

Reprise P0 : suivre le mandat Codex, vérifier `main` et la PR documentaire liée à l'Issue #682 (numéro de PR à relever), poursuivre audit/contrats indépendants puis implémentation par lots selon autorisations. Baseline de rédaction : `a3504a08c1032f8ba4af80a766beaa0266b6d8c5`. Pas de test de code effectué dans ce lot documentaire.

### Étape 3 — Point de reprise

Branche `feat/558-picking-gpu`, base `ca2b60fd` après #690. Vérifier les recettes Studio avant de préparer l’initialisation commune WebGL2/WebGPU de l’étape 4.

## Incrément 2D des zones GeoData

Reprendre sur feat/682-diagramme-2d, basée sur aa975a4. Consulter AUDIT-8-0.md. Relancer la recette P.118 sur une base locale jetable avec les bornes géographiques déjà présentes dans le dépôt. Voir [l’audit 8.0](AUDIT-8-0.md).

La PR aval #686 ajoute le test clavier du plan dans la recette GeoData. Les quatre tests du modèle passent.

Preuves locales : typecheck, build, quatre tests de géométrie/contrat et recette Chromium P.118 réussis. La recette générale API exige l’attestation de base DB-3. NEXT-READY : relier une composition versionnée et ses couches consultables à la définition de diagramme après validation CE-01.

La proposition CE-01 se trouve dans le complément des deux moteurs. La réouverture d’une composition historique nécessite un arbitrage sur les révisions de zone disponibles ; le démonstrateur utilise la révision active. Le test P.118 peut produire une capture de la figure par la variable OUT.

Reprendre le [volet Mission Dot](MISSION-DOT-FADI.md) au SHA de référence qui y est indiqué. Revérifier #683, #686, #688 et #558, puis poursuivre les sous-lots indépendants autorisés.

## Checkpoint Mission Dot 09 (6.12.2026)

- Branche `claude/project-thread-38ykf3-m09` : qualification du réemploi solaire F17 (documentaire, script de recette synthétique).
- Dernière preuve : recette 5/5 sous TZ=UTC et sous TZ=Africa/Casablanca, branche reportée sur main.
- PR #747 ; retenue par le coordinateur jusqu'à la preuve Chromium du retour du Maroc à GMT (20.09.2026), ajoutée (recette `moteur3d-soleil-casablanca.mjs`, tranche complements).
- Recette corrigée : elle vérifie que l'application suit le tzdata du navigateur (Chromium 141 de la CI antérieur à tzdata 2026c, garde +60 le 21.09) au lieu d'affirmer la date du changement. Suite : rien, attendre la CI et la fusion par la veille.
- Prochaine action : CI verte, fusion par la veille ; lots suivants 11, 12-13, 14, 17 un à un.

## Checkpoint F17 — temps légal de Planche

- Candidat local à valider, ni fusion ni mise en ligne attestée : [contrat d’autorité serveur](F17-FUSEAU-SERVEUR.md). Le lecteur et son Worker utilisent la même table versionnée ; un temps légal indéterminé n’est jamais remplacé par l’heure solaire.
- Contrôles locaux : 75 tests ciblés sur 9 suites, TypeScript Web/API/modèle. Chromium non joué sur ce banc : le lanceur système retourne 127, son binaire étant absent.
- Suite : jouer `node apps/web/e2e/moteur3d-fuseau-serveur.mjs` sur le banc CI avec l’API de l’image candidate, consigner les données réelles du navigateur et du Node serveur, puis appliquer le contrôle E‑19. Ne pas épingler ni déployer une image sans vérification du canari.

- 7.12.2026 : F17 fuseau serveur, changements d'heure signalés avec leur motif (diagramme, course, période, ombre, étude) ; témoin Chromium dans planche-etude-solaire.mjs. Détail : F17-FUSEAU-SERVEUR.md.
- 22.12.2026 : lot reposé sur ccf1c558f + DC-0, avec O47 (fuseaux ambigus) et O48 (azimut à un pôle). Chromium joué en local : heure légale, étude solaire, moteur 3D, emplacement, ensoleillement, irradiation, ombres, scènes et Studio 05, tous verts ; CI non jouée.

- 1.1.2027 : la PR des Diagrammes GeoData (réunie avec #971) apporte la fiche A11, service commun de superpositions (`lib/moteur-3d/superpositions.ts`, légende `components/superpositions/`), consignée dans STATUS.md. Reprise : CI de cette PR, puis fusion.
