# Reprise — Studio

## Reprise Studio 06, mesures reçues de Studio 05 (QA-29) — 2027-01-01 (heure suisse 22:20)

PR #975 : un poste de Studio 06 peut reprendre la quantité d'une mesure publiée par Studio 05. Lien, valeur et unité sont comparés à la publication ; une source retirée laisse au poste sa valeur, rien de neuf n'en est repris.

- Transmettre au Parcours une publication qui cite une mesure demande que sa source se consulte et s'exporte encore ; le refus nomme le motif.
- La matrice des échanges (révision 25) compte aussi l'export d'une version du catalogue du globe.
- Preuves et limites : `docs/workstreams/studio05/STATUS.md`, section QA-29 ; détail des règles : `STATUS.md`.
- Prochaine action : CI verte (DB-3 comprises, dont `analyse-sites-envois.test.ts`), puis fusion.

## Reprise X-435 · 2026-12-26

Le test de revue G1-03 a régénéré la ligne `natif-archive-export` pour la signature de `exportStudioArchive` (6 tests réussis). Les témoins HTTP de `projects-instantane.test.ts` et `documents-dessins-acces.test.ts` vérifient les refus après admission, le changement d'audience et le conflit de révision sans écriture.

La vérification sur base reste à jouer en CI sur DB-3, notamment `atelier-commands.test.ts` et `catalogue-archive-pool.db3.test.ts`.

## Reprise B7-étendu — 2026-12-22 (heure suisse 22:45)

Tracer, glisser ou zoomer dans une grande étude ne redessine plus le tableau des quantités ni la vue du niveau (posé sur la PR #919). Remplace B7b et B7c (pilote P.118 dans un travailleur), non repris : le calcul du plan ne prend que 3 à 6 ms sur 1 800 éléments, la lenteur venait des redessins.

- `docVue` (`VariantWorkspace.tsx`) et `PanneauQuantites` ne se refont que si le document, le niveau ou les droits changent ; changer de langue recharge la page. Une fonction passée au métré doit rester la même d'un affichage à l'autre (`gestesMetre`), sinon le tableau se redessine à chaque mouvement.
- Mesure locale, étude fictive de 1 800 éléments, plan sur un niveau, Chromium sans carte graphique : vingt mouvements d'un tracé passent de 7,5 s de blocage à aucune tâche de plus de 50 ms. À l'ouverture, une tâche d'environ 0,4 à 0,5 s reste (premier affichage de la page).
- Recette `studio-trace-fluide.mjs` : elle compte les redessins, elle échoue sur la version d'avant.
## Reprise troisième tête 3D — 2026-12-25 (heure suisse 22:40)

Rien à reprendre pour Studio : seule la limite connue de `IMPORT-PLANCHE.md` sur l'onglet d'une version antérieure est précisée.
## Reprise deuxième tête GeoData — 2026-12-26 (heure suisse 00:10)

- Côté Studio : Studio 06, le choix de la population suit la règle de la page et reste actif pendant un enregistrement ; Studio 05, le rapport produit en PDF est relu par sa recette ; Colorgram, rôle Eau commun à GeoData et Studio 05.
- Prochaine action : CI verte (DB-3 comprises) et relecture de l'écart avec la première tête, puis fusion.

## Reprise réunion GeoData — 2026-12-25 (heure suisse 22:10)

- Côté Studio : sites d'étude (0140), jeu de contexte borné par une zone ; une étude « bornée par une zone » n'est pas relue par une version antérieure.
- Prochaine action : CI verte (DB-3 comprises), relecture du report de main, puis fusion ; deuxième tête GeoData vers 1 h.

## Reprise groupe C — 2026-12-22 (heure suisse 20:25)

PR du groupe C (`claude/project-thread-1sgn9b-groupe-c6`), posée sur main `d9a40c72` (#914 fusionnée) : Planche (feuille gardée, zones OpenStreetMap, adresse sur la carte, mur, empreinte, copie qui garde sa fiche, brouillon, Info entité, LOD des toitures P.118, barre au téléphone, en-tête commun, envoi reconnu, adoption, ±0,00 non lu, Caler la texture), recettes.

- Fusion seule si la CI est verte ; GDAL (#916) et les tranches e2e (#917) sont à part.
- Recettes studio-import-planche et planche-ajuster-dynamique : la Planche est relue sur le serveur (l'envoi part en Blob).
- Prochaine action : D7 puis D1 à D6, une PR de deux ou trois lots à la fois, posée sur main.

## Reprise Position et membres — 2026-12-22 (heure suisse 18:00)

PR #915 (`claude/project-thread-yrmaee`) : les lectures d'un projet partagé suivent le droit d'export, y compris dans Studio. Règles : `docs/projets/position-du-terrain.md`. Elle contient le groupe B (#914, 440a4c04) et passe après lui.

- Une route ou un champ nouveau se déclare : `position-formes.test.ts` et `position-hors-projet.test.ts` nomment ce qui manque.
- Un code ou un nom de projet servi hors de ses routes passe par `identiteDeProjet` ; une route déclare les champs qu'elle contrôle.
- Mettre à jour une variante depuis une Planche demande le droit d'export, à l'aperçu et à l'application.

## Reprise B5-b — 2026-12-22 (heure suisse 16:50)

Branche `claude/project-thread-md3w9j` : essais Studio pris sous bail avec jeton (0101), rejeu unique par `requestId` (index 0105), courriels sous jeton (0102). Un essai interrompu passe en échec « interrompu », sans relance. Fiche : `../moteur-3d/ce-05/B5B-FILES-STUDIO-COURRIELS.md`.

- Prochaine action : constater les suites DB-3 en CI, puis fusion.
## Reprise groupe B — 2026-12-22 (heure suisse 16:30)

PR #914 (`claude/project-thread-1sgn9b-groupe-b3`) réunit IP-2, la suite Studio 05 (soleil, Comparer 1 à 8c, contours lot A), la façade P.118, le déplacement d'un mur et la feuille vide, sur le groupe A (#913).

- Fusion seule si la CI est verte ; #912 et #913 sont alors fermées avec renvoi.
- La révision 1 de la façade P.118 ajoute la fenêtre `EX118-rdc-windows-22` : le modèle typé de l'exemple compte 1754 objets.
- Les scénarios de l'essai DB-3 des sites sont rangés sous `apps/api/src/testing/` (INV-010).

## Reprise IP-1b — 2026-12-22 (heure suisse 13:45)

PR #911 porte la saisie gardée, l'aiguillage et IP-1b (import de la Planche dans les cartes 01 à 04). Détail et limites : `IMPORT-PLANCHE.md`.

- Fusion après #909 et #910, CI verte et relecture favorable.
- Les objets IFC sans origine prouvée et les données hors liste blanche restent dans la Planche.

## Reprise LOD-S2 et LOD-S3 — 2026-12-22 (heure suisse 07:00)

Branche groupée `claude/project-thread-2ex99e-lod-s2` : DALLES-P118 (580f2486), IFC-GEO (337f2507), LOD-S1-R, LOD-P8-R, LOD-S2, LOD-S3. Relecture demandée sur la tête unique ; aucune PR ouverte.

- Ordre retenu : #890, PC-1, #896, puis cette branche, puis F07.4 suite et LOD-P9. Un seul report de main, après #896.
- À ce report, la matrice d'échanges prend les révisions 16 (#896), 17 (LOD-S1) et 18 (LOD-S2) : recalculer les empreintes, régénérer `MATRICE-ECHANGES.md`, puis `REVUE-G1-03.md` (`STUDIO_REVUE_G1_ECRIRE=1`).

## Reprise LOD-S1 — 2026-12-22

- La conversion v3 de P.118 ajoute une collection facultative de poteaux de source. Les six variantes reçoivent chacune 20 implantations dans leur révision initiale. Les documents antérieurs restent lisibles et les données d’esquisse demeurent en provenance. [Visa](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-7931248974)
- La recette `apps/web/e2e/studio-exemple-p118.mjs` reste en CI. Elle relit les racines, les têtes et l’archive restaurée. Les deux listes `E2E_HORS` l’excluent des recettes préproduction par défaut car elle crée un compte.
- Avant intégration, réunir le fragment anglais par union et relancer les builds, le typecheck, les tests et la recette. Les validations locales partielles et le passage de relais sont suivis dans l’issue de coordination. [Remise et créneau du catalogue](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-7932972284)

## Checkpoint 2026-12-21 (heure suisse 16:10) — Studio 06 ECO-L08c intégré, ECO-L09 complété

Branche `claude/project-thread-3as8t1`. ECO-L08c (session serveur) appliqué et intégré, relecture serveur traitée (P1-1 DB-3 Portfolio, P2-2 motif par familles). Recette transversale : volet « publier puis modifier » ; matrice ECO-A18 et A19 « Vérifié ». Studio 06 est complet sur la pile ; la PR attend le signal du fil « Relancer les travaux de Fadi ». Condition d'ordre : à l'intégration de Studio 05 (ASP-L14d), monter une autorité Portfolio composite 05 + 06 avec sa recette DB-3. Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-21 (heure suisse 15:05) — Studio 06 ECO-L08d

Branche `claude/project-thread-3as8t1`. ECO-L08d livré (rattachement d'une étude à un projet dans Cadrer). Suivant : appliquer ECO-L08c (Publier, Transmettre, page admin) de la session serveur et harmoniser `cadre-etude.ts`, puis le volet « publier puis modifier » de la recette transversale et la matrice (A18, A19).

## Checkpoint 2026-12-21 (heure suisse 15:05) — Studio 06 ECO-L09

Branche `claude/project-thread-3as8t1`. ECO-L09 livré (recette transversale et matrice d'acceptation). Reste : ECO-L08c et L08d (interface de publication et de transmission, session serveur), puis volet « publier puis modifier » de la recette transversale et mise à jour de la matrice (A17 exports, A18, A19). Voir la [matrice](../../../Studio/06%20Analyse%20economique/ECO-L09-matrice-acceptation.md).

## Checkpoint 2026-12-21 (heure suisse 14:40) — Studio 06 ECO-L04

Branche `claude/project-thread-3as8t1`. ECO-L04 livré (L04a modèle, L04b refus API, L04c interface ; quantités ressaisies, raccordement K2 réservé au maître d'ouvrage). ECO-L08a (modèle de publication) appliqué ; ECO-L08b (persistance, migration 0113) livré par une session serveur ; reste ECO-L08c (interface, maquette d'abord) puis ECO-L09. Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-21 (heure suisse 01:50) — Studio 06 ECO-L05

Branche `claude/project-thread-3as8t1`. ECO-L05 livré (diagnostic territorial et demande potentielle, sans migration). Reste : ECO-L04 et ECO-L08 après fusion de la voie D (contrats K2 et K5), puis ECO-L09 (recette transversale). Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-21 (heure suisse 01:20) — Studio 06 ECO-L07

Branche `claude/project-thread-3as8t1`. ECO-L07 livré (échéancier des postes, flux par période et VAN / TRI enregistrés ; bloc de session retiré de la page Studio 06, conservé pour S03). Prochains lots : ECO-L05 (diagnostic et demande, éventuellement confié à un agent externe), ECO-L04 et ECO-L08 après fusion de la voie D, ECO-L09. Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-21 (heure suisse 00:45) — Studio 06 ECO-L06

Branche `claude/project-thread-3as8t1`. ECO-L06 livré (onglet Comparer : comparaison de deux scénarios, écarts attribués, plages de sensibilité justifiées enregistrées dans le document de l'étude, sans migration). Prochains lots : ECO-L07 (flux et calendriers), puis ECO-L05 ; ECO-L04 et ECO-L08 attendent la fusion de la voie D (contrats K2 et K5). Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-21 (heure suisse 00:13) — Studio 06 ECO-L03

Branche `claude/project-thread-3as8t1`. ECO-L03 livré (scénarios et estimation initiale dans l'onglet Analyser, enregistrés avec l'étude, sans migration). Prochain lot : ECO-L04 (métrés, prix et couverture des postes ; dépend du contrat K2 des métrés F11), plan visé et maquette d'abord. Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-20 (heure suisse 23:50) — Studio 06 ECO-L02

Branche `claude/project-thread-3as8t1`. ECO-L02 livré (migration 0104, sources scellées, droits relus, onglet Données). Prochain lot : ECO-L03 (scénarios, programme et postes de coût), maquette d'abord. Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-20 (heure suisse 23:35) — Studio 06 ECO-L01

Branche `claude/project-thread-3as8t1`. ECO-L01 livré (migration 0103, `/studio06/api/etudes`, onglet Cadrer). Prochain lot : ECO-L02 (sources et qualification : façades G23/G24, levée du refus `source_not_connected`), plan visé et maquette d'abord. Voir le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md).

## Checkpoint 2026-12-20 (heure suisse 22:55) — Studio 06 ECO-L00

Branche `claude/project-thread-3as8t1` (pile : `claude/project-thread-1sgn9b-s02` puis ce lot). Reprendre par le [plan 06](../../../Studio/06%20Analyse%20economique/Fadi-06-Plan-Implementation.md) : prochain lot ECO-L01 (étude autonome enregistrée, migration 0103), après visa de la maquette de l'onglet Cadrer.
## Checkpoint 2026-12-20 (heure suisse 23:05) — A15.2 : REVUE-G1-03 régénérée pour `studio_emprises`

PR #850 (voie A), branche `claude/project-thread-jhk8tw-a15`.

- A15.2 renomme le témoin `GET /agents/journal` de `routes/studio-agents.test.ts` ; `REVUE-G1-03.md` est régénérée (`STUDIO_REVUE_G1_ECRIRE=1`, revue-g1 6/6). Aucun changement de produit Studio hors outil d'agent en lecture seule.

## Checkpoint 2026-12-20 (heure suisse 20:30) — LOD-Q11-R3 : unicité des GlobalId des nouveaux prismes, 38 baies conservées

PR « Q11-R3 sur main b1b12264 », branche `claude/project-thread-jhk8tw-q11r3`, base `main` b1b12264.

- Corrige #843, qui avait été fusionnée sans Q11-R3 (règle 7, A #825 7892666572 : 37 baies au lieu de 38). `import-ifc.ts` vérifie et réserve ensemble l'ID du prisme et ses clés `pset|solid` et `rel-pset|solid`, à chaque suffixe (patch F2 `23f6c0d3`).
- Le refus d'identité native ajouté dans `preuves-studio.ts` par `d33c516c` est retiré : il gardait l'unicité mais perdait la baie. Le natif garde son StudioId et le prisme prend le suffixe.
- Témoins `identite-studio.test.ts` : quatre variantes de dalle (pset et rel-pset, en source et en cible, 38 baies sur deux cycles), mur triangulaire au suffixe `-3`, et témoin P2 Codex réécrit. Les six sont rouges sur main b1b12264 et verts avec le correctif.
- P2 Codex (#845) : les murs et les baies convertis (non natifs) réservent aussi leurs clés dérivées (`pset|wall|`, `pset|opening|`, `rel-voids|`, remplissage), avec un témoin de mur rectangulaire tiers.
- Contrôles locaux : vitest atelier-model (1 485), revue-g1, recette `studio-p118-q11.mjs`. Non joués localement : tests API sur base DB-3.

## Checkpoint 2026-12-20 (heure suisse 19:05) — LOD-Q11 : identités Studio P.118 à la réimportation IFC

PR [#843](https://github.com/RachEma-ux/Fadi/pull/843), branche `claude/project-thread-jhk8tw-q11`, base `main` e86d3b84.

- Studio : reprise des identités attestées des murs et des baies (Q11a), métré P.118 qualifié sur deux cycles (Q11b), recette `studio-p118-q11.mjs` (Q11c), preuve du vide et de son remplissage à la réimportation (Q11-R), motif natif exact et GlobalId sans collision au réexport (Q11-R2).
- P2 Codex (#843) : un StudioId natif égal à la clé dérivée d'un produit converti par le même import (`pset|solid|ifc-…`) est refusé ; témoin `identite-studio.test.ts`.
- `REVUE-G1-03.md` régénéré (champs StudioDocument lus par `maquette-ifc-import`).
- Contrôles locaux : vitest atelier-model (1 479), web import Studio, revue-g1, recette `studio-p118-q11.mjs` en fr 1 280 px et en 390 px. Non joués localement : tests API sur base DB-3 (la CI fait foi).
- Aucun statut du registre changé ; compteurs inchangés.

## Checkpoint 2026-12-20 (heure suisse 08:55) — LOD-5 : sujets BCF ancrés sur les produits IFC d'une révision

PR [#829](https://github.com/RachEma-ux/Fadi/pull/829), branche `claude/project-thread-1sgn9b-lod-5`, base `main` b4e2e1dc.

- Studio : sujets BCF ancrés sur les produits IFC d'une révision (patchs de Dot, items 168-170) ; à l'export, les GUID IFC reçus et non résolus sont réécrits tels quels, sans provenance ; motif de liaison non résolue affiché dans le panneau des observations.
- Atelier : vues BCF reliées aux produits IFC de la révision importée ; réimport idempotent ; identité BCF gardée à la mise à jour d'une vue.
- `REVUE-G1-03.md` régénéré (nouveaux exports BCF).
- Contrôles locaux : typecheck, vitest atelier-model (échanges BCF), `studio-pub.preuves-pub.test.ts`, revue-g1, web observations et i18n. Non joués localement : tests API sur base DB-3 et e2e complet (la CI fait foi).
- Aucun statut du registre changé ; compteurs inchangés.

## Checkpoint 2026-12-20 — K5 et réception privée S04/P01

La fiche de lot fixe la forme unique `studio.parcours-handoff/1`, les relectures des droits auteur et destinataire et le choix explicite d’une étape existante. Le service Portfolio ne garde que les références et empreintes versionnées. La vérification d’accès à l’écriture est répétée sous les verrous natifs de projet et de participation. La lecture conserve la version demandée au retrait d’une source. [Fiche du lot](../../../analyses/missions/voie-d-lot-4-mission.md) · [Visa du plan](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7881142470)

La migration Portfolio porte le numéro 0069 (`apps/api/src/db/migrations/0069_portfolio_projet.sql`, attribué à l’intégration) ; le test de schéma et la recette API sur la cible DB-3 suivent. L’autorité de production reste nulle. La recette `apps/web/e2e/parcours-portfolio.mjs` couvre le volet avec des services synthétiques. Les recettes `parcours-portfolio.mjs` et `studio-s02-s03.mjs` sont inscrites dans la tranche CI « parcours » ; la preuve en base suit les créneaux d’intégration.

## Checkpoint 2026-12-20 — Reprise Dot S02, S03 et lien S01

Le calcul de `codex/voie-d-lot-3` part de la base autorisée `f7c35c04`. Les fragments d’interface partent du calcul intégré sous `2d04f199`. Le calculateur et le comparateur ont leurs témoins purs. La recette `apps/web/e2e/studio-s02-s03.mjs` a passé Chromium en FR à 1 280 px et en EN à 390 px avec des services de recette isolés. Rejouer la bascule FR/EN sur un build stable en attendant le chargement observable des écrans. Le stock D1 a documenté une intermittence de chargement des chunks après bascule de langue. [Diagnostic Dot](https://github.com/RachEma-ux/Fadi/commit/ec267b90)

La conservation durable des scénarios et la transmission d’un résultat S01 versionné demandent leurs mandats propres. La [fiche de lot](../../../analyses/missions/voie-d-lot-3-mission.md) conserve la correspondance des fichiers Dot, en particulier les intentions S01 reprises par Studio 05. Les fichiers partagés sont des fragments distincts. [Visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7880430991)

## Checkpoint 2026-12-20 (heure suisse 00:40) — Studio 05 : données, persistance, terrain et contexte (ASP-02 à ASP-04, L04a-L04b)

PR [#816](https://github.com/RachEma-ux/Fadi/pull/816), branche `claude/project-thread-1sgn9b-studio05-l02`, base `main` df56a1d161069320d51f6e90efa7c9fe13ffbdeb.

- Persistance des études Studio 05 (`apps/api/src/routes/analyse-sites-etudes.ts`, renommée depuis `studio05.ts` : le test des contrats Studio lit `routes/studio*.ts` comme routes Studio de projet), lectures Sites et Zones (L04a), contexte canonique repris, retiré et contrôlé par l'API (L04b de Codex D, `apps/api/src/lib/studio05-contexte.ts`).
- Référence de site : validée côté serveur ; chacun de ses couples (lectures, sources des périmètres) doit figurer dans les sources de la révision ; stockage, consultation et export les contrôlent tous (P1 Codex).
- Matrice des échanges révision 15 (reprise du brouillon par `lireImportEtude`) ; `MATRICE-ECHANGES.md` et `REVUE-G1-03.md` régénérés.
- Contrôles locaux : typecheck, vitest ciblés (domain-model, analyse-sites, matrice, studio-contrats, revue-g1), recettes `studio05-analyse-sites.mjs` et `studio05-terrain.mjs` (mesure Globe 360 px neutralisée en local seulement). Non joués localement : tests API sur base DB-3 (la CI fait foi).
- Aucun statut du registre changé ; compteurs inchangés.

## Checkpoint 2026-12-19 (heure suisse 09:30) — Studio 05 : entrée autonome et coque ASP-L00–L01

PR [#800](https://github.com/RachEma-ux/Fadi/pull/800) (remplace le brouillon #789), branche `claude/project-thread-1sgn9b-studio05`, base `main` 3dee0f1d1ebd843d16029bacb1c53a88eed757cc.

- Studio 05 « Analyse de sites de projets » : entrée autonome depuis la console, sept onglets (00 Globe-Map puis 01–06) portés par l'adresse, aucune requête de projet, configuration de brouillon exportée et relue (`apps/web/src/modules/studio/analyse-sites/`).
- Matrice des échanges révision 14 : `natif-studio05-brouillon` (export) et `natif-studio05-brouillon-import`, capacité `studio05-brouillon` (édition « non évaluée ») ; documents générés `MATRICE-ECHANGES.md` et `REVUE-G1-03.md` régénérés ; traductions anglaises ajoutées.
- Couleurs et points de rupture de `analyse-sites.css` ramenés sur les valeurs normalisées du plafond de design (validé par le coordinateur, aucune exception).
- Recette `apps/web/e2e/studio05-analyse-sites.mjs` branchée dans la CI (tranche `complements`) et donc dans E2E_DEFAUT.
- Contrôles locaux : typecheck, vitest web (2113), atelier-model (1413), revue-g1, echanges-ui, plafonds, check-continuity. Non joués localement : tests API sur base, e2e complet (la CI fait foi).
- Aucun statut du registre changé ; compteurs inchangés. Suite : ASP-L02/L03 (données et persistance), lot séparé.

## Checkpoint 2026-12-08 — Studio 05 approved-interface implementation plan

Bounded documentation unit [#786](https://github.com/RachEma-ux/Fadi/issues/786), branch `docs/786-studio05-faithful-implementation-plan`, base revalidated at `8903e1296a538d17cfeadc2229ecba6b8803696d`. [PR #787](https://github.com/RachEma-ux/Fadi/pull/787).

- Added the [complete implementation plan](../../../Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md), [reference manifest](../../../Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Reference-Manifest.json) and [directory index](../../../Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Index.md) in the owner-requested folder.
- The approved HTML version 1 is frozen by SHA-256 `d958710fc9c2dd3197726e19ea38be4f4dcba026cc507aed3248e8072cd8e9d8`. Its seven tabs start with **00 Globe-Map**, followed by the unchanged 01–06 workflow.
- The plan specifies exact colours/fonts/layouts, all screens and interactions, current-code integration, database-backed catalogue history, contracts/persistence, 16 ASP lots, 34 QA scenarios and complete 34-board/36-GDE-family traceability.
- Verified documentary evidence: JSON parsing and inventory counts; exact 45 image, five font, three stylesheet and ten script-block fingerprints; source/reference links; independent UI, globe and repository reviews. Plan SHA-256 `5617f47a3eeb44f71859d2a455512680a25c369130bc2c17dbc1ba425eb40366`; manifest SHA-256 `34f0e8763de6f8d083d9d126de4e98ff5576869859ff115c57e8cdbd27eff177`.
- Repository check adjustment: the directory index uses the unique name `Fadi-05-Index.md`; this resolves the SUIVI-02 basename collision without changing any check. At the first documentation commit, mission coverage passed (31 missions, 630/630 tasks), but its report upload failed because GitHub artifact storage was full. No artifact deletion or infrastructure change is performed.
- This is a plan and reference package. No application code, database migration, deployment, main merge, scientific acceptance or programme counter promotion is performed. Existing application checks at the inspected base include failures; no new application test pass is claimed.

Resume by reading the plan and manifest, rechecking current main/CI and the linked review, and preserving the approved HTML identity. The next implementation slice is the autonomous 05 entry/shell and faithful Globe-Map, followed by canonical registry/API history and study persistence. Do not treat this documentary completion as acceptance of a method, a release, or the existing programme. Preserve the historical checkpoints below.

## Checkpoint 2026-11-26 (heure suisse 16:10) — Planche 3D : pousser / tirer à la SketchUp et export direct vers Blender

- Demande du maître d’ouvrage : pousser / tirer à la SketchUp et export direct vers Blender pour le rendu.
- Pousser / tirer interactif (`apps/web/src/modules/studio/vue3d/pousser-tirer.ts`, pur, et `Vue3DStudio.tsx`) : l’outil
  `studio.solide.face-decaler` saisit au pointeur une face d’un solide libre, la face haute ou basse d’un objet extrudé ou un
  contour fermé à plat ; glisser (ou clic, déplacement, clic) le long de la normale, inférence sur le plan des faces
  parallèles et sur le sol, sinon pas de 1 cm ; distance au clavier (m / cm / mm, virgule ou point), double-clic = répéter
  la dernière distance, Échap = annuler. Aucune commande nouvelle : `studio.solide.face-decaler` et `studio.objet.extruder`
  (direction donnée par le geste). Tests : `pousser-tirer.test.ts` (7).
- Export glTF 2.0 (`packages/atelier-model/src/studio/export-gltf.ts`, contrat `studio-export-gltf/1`) : maillage par calque,
  matériaux tirés des apparences, caméras des scènes, contours en lignes ; et script Blender `.py` (glTF embarqué, unités
  métriques, Cycles, caméra active, `-- --blend chemin` enregistre le `.blend`). Route `GET …/export-3d?format=gltf|blender` ;
  commandes « Exporter glTF » (Ctrl+Maj+F5) et « Exporter vers Blender » (Ctrl+Maj+B), icônes propres. Matrice des échanges
  révision 13 (`maquette-gltf`, `maquette-blender` livrés ; import glTF non livré).
- Validé dans Blender 5.3 réel (module `bpy`) : coordonnées Studio conservées, volumes justes, matériaux (verre transmissif),
  caméra de scène, `.blend` enregistré. Recette navigateur du geste non jouée dans cette session (déclarée).
- Aucun statut du registre changé ; compteurs inchangés.

## Checkpoint 2026-11-26 (heure suisse 04:45) — libellés NAV-001 mobile et RISQ-02 suivent la barre du bas (chantier Design L6)

- PR #436 (chantier `design`, lot L6) : au téléphone, la navigation de Fadi passe du rail à la barre du bas. Les contrôles
  cités par le registre sont renommés dans `studio-navigation.mjs` (« NAV-001 mobile : entrée Studio présente et visible
  (barre du bas) ») et `studio-domaines.mjs` (« RISQ-02 téléphone : … la navigation de Fadi (barre du bas) reste affichée,
  aucun mode immersif ») ; `task-register.json` cite les nouveaux libellés, documents d'état régénérés
  (`etat-studio.mjs --ecrire`). Aucun statut du registre changé ; compteurs inchangés.

## Checkpoint 2026-11-03 (heure suisse 06:20) — MIG-COEX-04 amendée (D-BD-12, chantier base-donnees, #384)

- Décision du maître d'ouvrage du 2 novembre 2026 (D-BD-12) : la règle « ne jamais supprimer » de MIG-COEX-04 admet des
  actions de maintenance déclarées (ADR-STUDIO-PILOTE-01 **P-13**) : quarantaine locale vidée par `forgetDevice` et
  élaguée au-delà de 30 jours (PR #385).
- `task-register.json` : libellés des deux preuves MIG-COEX-04 alignés sur les tests renommés ; rapports
  `docs/ai-team/reports/etat-studio/` régénérés ; empreinte de la checklist dans `docs/ai-team/missions.json` mise à jour
  (texte de MIG-COEX-04 seulement, affectations inchangées). BD-4.8 (D-BD-7) : une commande Studio verrouille sa variante
  (`FOR UPDATE`) et le projet en `FOR SHARE` ; confirmation métier de l'équipe Studio souhaitée. Aucun statut du registre changé.

## Checkpoint 2026-11-02 (heure suisse 05:45) — journal des publications : base d'autorité (règles communes CR-C2)

- PR #282 reprise sur `main` (chantier `collaboration-rules`, CR-C2) : chaque nouvelle entrée de
  `studio_publication_events` porte sa base d'autorité (`authority`, colonne additive), affichée « au titre de … » ;
  introduction du panneau des publications reformulée. Aucun statut du registre Studio changé.
- `REVUE-G1-03.md` régénéré par son test (`revue-g1.test.ts`) : la preuve citée pour deux routes de tâches est
  désormais le test E6 de `app.test.ts`. Compteurs du registre inchangés.

## Checkpoint 2026-10-26 (heure suisse 11:30) — vague 3 promue, bilan et demande unique d'interventions

- PR #336 (vague 3) fusionnée (`main@02c0dc2b`), CI verte sur `main`. Promotion : X.1-01, X.1-04, X.1-05, X.1-06 Vérifiées.
- TR-EX-046 promue : `completer_preuves.py` sautait les suites de la liste DB-3 même quand le job avait tourné sur la base
  attestée ; il lit désormais le verdict « DB-3 actif » du journal du job (test ajouté, joué par `continuity.yml`).
- SUIVI-06 Vérifiée (HANDOFF tenu par checkpoints, contrôlé par `check-continuity` et ses tests sur `main`).
- Suites relues : R.1-01 (candidat proposé `main@02c0dc2b`), G4-01, G4-02 (81 / 85 fonctions, 31 / 35 décisions), R.4-02
  (phase B livrée au dépôt, non installée).
- `DEMANDE-INTERVENTIONS.md` : demande unique d'interventions externes (maître d'ouvrage, administrateur), chaque acte avec
  les obligations qu'il débloque ; `DOSSIER-G4.md` à jour ; bilan dans `recettes/ACHEVEMENT-STUDIO.md`.
- Compteurs recalculés du registre : **0 À définir / 29 À faire / 7 En cours / 0 Implémenté / 9 Bloqué / 526 Vérifié / 59 Accepté**. **P630=585/630**.
- Reprise : attendre les actes de `DEMANDE-INTERVENTIONS.md` (ordre conseillé : B2 → A1 → A2 / A3 → B1 → A7 → A8 / B4).

## Checkpoint 2026-10-26 (heure suisse 09:20) — vague 3 intégrée (fonctions de modèle absentes)

- PR #334 fusionnée (promotion de la vague 2 : 28 obligations Vérifiées, 5 agrégats clos).
- Vague 3 intégrée sur la branche de travail (lots W3-A à W3-D, détail et décisions dans `recettes/ACHEVEMENT-STUDIO.md`) :
  blocs définis par l'utilisateur et contraintes géométriques 2D (X.1-01) ; niveaux comme objets, composants 3D et poteaux /
  poutres / dalles, IFC `IfcBuildingStorey` réel (X.1-04) ; surfaces NURBS et de subdivision de Loop, conversion explicite en
  solide recalculée par le serveur (X.1-05) ; fusion de variantes à trois voies avec conflits résolus explicitement,
  annulable (X.1-06). Les quatre obligations sont inscrites **Implémenté** ; recettes `studio-w3a` à `studio-w3d` en CI.
- Libellé A.3-08 du registre reporté (le composant 3D et les surfaces complexes sont désormais disponibles).
- Compteurs recalculés du registre : à cette date 520 Vérifié, 59 Accepté, 9 Bloqué, 5 Implémenté, 8 En cours, 29 À faire, 0 À définir ; 579 obligations sur 630 closes.
- Reprise : CI de la PR de la vague 3, fusion, promotion après la CI verte de `main`.

## Checkpoint 2026-10-26 (heure suisse 06:35) — promotion de la vague 2 et agrégats de recette

- PR #332 (vague 2 : G1–G5) fusionnée dans `main` (2e1564d7), CI verte sur `main`. `completer_preuves.py --reference
  origin/main` : 73 preuves rattachées à l'exécution verte ; **28 obligations promues Vérifié** (dont TR-EX-002, TR-EX-016,
  TR-EX-027, TR-INV-013, TR-IF-003, TR-IF-006, TR-AC-001/002/004/005/010, MES-05, J4, X.1-02/07/08). TR-EX-046 reste
  Implémenté (suite API DB3 non exécutée sur `main`).
- Agrégats de recette clos par **jonction des preuves exécutées** de chaque obligation citée (rapprochement
  `AGREGATS-RECETTE.md`) : REC-A-02, REC-E-01, REC-E-02, F.3-04, J6 → Vérifié. Restent ouverts : REC-B-01 (désignation du
  build et du profil de référence par le maître d'ouvrage, DEC-13 / TR-AC-011) et REC-C-02 (profils GPU sur appareil réel,
  EXTERNE).
- Vague 3 engagée (blocs et contraintes X.1-01, niveaux / composants / structure X.1-04, surfaces libres X.1-05, fusion de
  variantes X.1-06).
- Compteurs recalculés du registre : à cette date 520 Vérifié, 59 Accepté, 9 Bloqué, 1 Implémenté, 12 En cours, 29 À faire, 0 À définir ; 579 obligations sur 630 closes.
- Reprise : intégrer la vague 3, CI, fusion, promotion.

## Checkpoint 2026-10-26 (heure suisse 06:40) — vague 2 : G2 intégré, revue Codex #332 et TR-EX-059

- **Lot G2** (outils et BIM) intégré dans la PR #332 : échelle d'accès (TR-EX-027), accrochage ambigu résolu (TR-AC-004),
  cote de face 3D (TR-INV-013), « Approuver » par rôle (TR-AC-010), enveloppe complète (TR-IF-006), TR-IF-003, MES-05 ;
  inscrits **Implémenté** (preuves « test prescrit »), promotion après la CI verte de `main`. Raccourcis hors collision :
  Approuver Ctrl+Maj+F11, Échelle d'accès Ctrl+Maj+F12, Cote de face 3D Maj+F12 ; recette `studio-g2.mjs` branchée en CI
  (lot `complements`, Mailpit requis, donc hors `E2E_DEFAUT` de la préproduction).
- **Revue Codex #332** (deux P2, lot G1) corrigée : une symétrie garde la cote sur la même face physique (ancres recalculées
  par point transformé, lien rompu et « à résoudre » sans correspondance prouvée) ; une cote copiée avec son mur est reliée
  au mur copié (copie et symétrie avec copie). Tests ajoutés, vérifiés par mutation.
- **TR-EX-059** (recette `studio-g4.mjs`) : le seuil « calcul d'au moins 1 s » était propre à la recette (EX-059 dit
  « susceptible de bloquer durablement ») et dépendait de la machine : l'union bornée par `STUDIO_LIMITES_EXACTS` dure
  982 ms sur la CI, ~3 s ici ; une charge plus lourde dépasse les bornes du résultat exact (vérifié : 448, 512, 640 sommets
  et escalade sur résultat engagé → « résultat illisible »). Seuil retenu : **2,5 × le budget INP (500 ms)**, la
  contre-épreuve de même durée sur le fil principal devant rendre « bloque » (inchangée). Décision technique réversible.
- Compteurs recalculés du registre : à cette date 487 Vérifié, 59 Accepté, 9 Bloqué, 29 Implémenté, 12 En cours, 34 À faire, 0 À définir ; 546 obligations sur 630 closes.
- Reprise : CI de #332, fusion, puis `completer_preuves.py` sur `origin/main` et promotion des obligations de la vague 2.

## Achèvement — PR #330 fusionnée, promotion, vague 2 (G1, G3, G4, G5) — 26 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@085a8f3` (PR #330 : lots PUB, REND et OUT, CI verte).

Ce qui a été fait :
- **PR #330 fusionnée** ; CI de `main` verte sur le commit de fusion.
- **Promotion** : 55 obligations des lots PUB, REND et OUT et du contrôle de PR passent « Vérifié ».
- **Vague 2 intégrée** : parcours du dessin au dossier publié, cote associative, états dérivés des contenus (G1) ; exports OBJ / STL / STEP, capacités par sens, corpus et références visuelles (G3) ; mesures avec verdict et contrôle des régressions pertinentes (G4) ; règles d'alerte, mesure des noyaux, spécification du redémarrage, rattachements (G5). Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 487 Vérifié, 59 Accepté, 9 Bloqué, 22 Implémenté, 19 En cours, 34 À faire, 0 À définir ; 546 obligations sur 630 closes.

Prochaine action : CI verte de cette PR, fusion, promotion de la vague 2, puis lot G2 et bilan.

## Achèvement — PR #328 fusionnée, promotion des preuves, intégration PUB / REND / OUT — 26 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@4304050` (PR #328 : lots REG, DEC, F et CMD, CI verte y compris DB-3).

Ce qui a été fait :
- **PR #328 fusionnée** ; CI de `main` verte sur le commit de fusion.
- **Promotion** : 56 obligations des lots REG, DEC, F et CMD passent « Vérifié », leurs preuves rattachées à l'exécution verte de `main`.
- **Lots PUB, REND et OUT intégrés** sur cette branche (recettes jouées en local : studio-pub, studio-rend, studio-out, studio-navigation, publication, observations, exigences, visualisation, contrats, interface anglaise) ; leurs obligations restent « Implémenté » jusqu'à la CI verte de `main` après fusion. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 432 Vérifié, 59 Accepté, 9 Bloqué, 56 Implémenté, 35 En cours, 39 À faire, 0 À définir ; 491 obligations sur 630 closes.

Prochaine action : CI verte de cette PR, fusion, promotion des obligations PUB / REND / OUT, puis intégration de la vague 2 (lots G1 à G5).

## Achèvement — intégration du lot OUT — 26 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, au-dessus des lots PUB et REND.

Ce qui a été fait :
- **Lot OUT** : contrat d'exécution et fiches d'outils, quota d'invocation, états des tâches et Workers validés, profils d'outils, caches par build, instanciation, basculement, accrochage parallèle.
- **Intégration** : raccourci de l'accrochage parallèle déplacé sur Ctrl+Maj+F6 (Maj+F6 reste à « Créer un graphisme »), fiches d'outils complétées des outils du lot REND, matrice d'échanges en révision 7. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).
- **Les huit lots d'achèvement sont intégrés** ; restent les obligations de mesure sur données réelles et d'appareil réel, et les actes du maître d'ouvrage.

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 9 Bloqué, 112 Implémenté, 35 En cours, 39 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : CI verte, passage « Vérifié » des obligations « Implémenté », fusion, puis build candidat et bilan.

## Achèvement — intégration des lots PUB et REND — 26 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, au-dessus des lots REG, DEC, F et CMD (PR #328).

Ce qui a été fait :
- **Lot PUB** : observations bloquantes, manifeste et dossier de conception, vues de coupe, résultats quantitatifs, BCF 2.1 dans les deux sens, conclusions de contrôle.
- **Lot REND** : graphismes, repères et système de projet, provenance des sources, règle des accélérations (index spatial autorisé, Canvas refusé), mesures S1–S7.
- **Intégration** : auteur du rendu exigé jusque dans l'illustration (réserve TR-EX-071 levée), matrice d'échanges en révision 6, recettes branchées en CI. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 9 Bloqué, 90 Implémenté, 53 En cours, 43 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : CI verte, passage « Vérifié » des obligations « Implémenté », fusion, puis lot OUT.

## Achèvement — intégration des lots REG, DEC, F et CMD — 26 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@1fd6fbd` (lot API, PR #326).

Ce qui a été fait :
- **Lots intégrés** : règles de preuve et protocole de PR (REG), décisions P-12 et porte G4 automatisée (DEC), illustrations, agents MCP sous confirmation humaine et extensions (F), effets des commandes, essais, migrations de schéma et bascule (CMD).
- **Réouverture durable (A.1-07)** : la CI redémarre désormais PostgreSQL et l'API entre la phase initiale et la phase de réouverture.
- **Registre** : 65 obligations inscrites « Implémenté » en attendant l'exécution CI verte de la PR, puis passage « Vérifié » ; les verdicts partiels restent ouverts avec leur suite. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 9 Bloqué, 65 Implémenté, 73 En cours, 48 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : CI verte de la PR, passage « Vérifié » par `completer_preuves.py`, fusion, puis lots PUB, OUT et REND.

## Achèvement — lot DEC : décisions P-12 implémentées — 26 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@1fd6fbd` (lot API, PR #326), avec le lot REG.

Ce qui a été fait :
- **Décisions P-12** : copie indépendante de variante, tolérances des gestes, alternatives clavier et focus 2D ⇄ 3D, journal d'accès avec purge à 12 mois, refus sous verrou et sur le projet de référence, quarantaine locale des montées de version, façade de contexte et pureté du modèle.
- **Porte G4 automatisée** : signalée à chaque commit, stricte à la Release ; aujourd'hui la livraison est refusée (BLOC-06 et BLOC-07 non encore vérifiés).
- **Registre** : 12 obligations du lot DEC et 24 du lot REG inscrites « Implémenté » en attendant l'exécution CI de la PR ; TR-INV-010 attend le lot F. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 11 Bloqué, 36 Implémenté, 93 En cours, 55 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : retrouver l'exécution CI verte de la PR, passer les 36 obligations « Vérifié », puis intégrer le lot suivant.

## Achèvement — lot REG : règles de preuve et protocole de PR — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, au-dessus du lot API (PR #326).

Ce qui a été fait :
- **Règles de preuve en CI** : un « Vérifié » exige désormais une preuve étiquetée, datée, versionnée et, pour un test, l'exécution de CI qui l'a jouée ; 3 416 preuves existantes complétées par des données réelles ; nouvel état « Implémenté ».
- **Suivi et sécurité** : contrôles du suivi (141 chaînes complètes), documents d'état générés, analyse de secrets (0 constat), protocole de PR contrôlé (décision P-13 : nommage de branche conseillé, Issue propre exigée).
- **Lot REG** : 24 obligations inscrites « Implémenté » en attendant l'exécution CI de la PR, 8 restent partielles. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 11 Bloqué, 24 Implémenté, 104 En cours, 56 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : retrouver l'exécution CI verte de la PR, passer les 24 obligations « Vérifié », puis intégrer le lot suivant.

## Achèvement — lot API : contrats versionnés — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@227fcd1` (P-12, PR #325).

Ce qui a été fait :
- **Contrats versionnés** : les 79 routes de l'API Studio portent chacune un contrat `studio-api-<nom>/<n>` (en-tête `X-Studio-Contrat`, schéma de réponse strict, version incompatible refusée sans écriture), et le relevé de performance un schéma versionné.
- **Contrôle en CI** : toute nouvelle route sans contrat fait échouer les tests ; la recette `studio-contrats-api` est branchée en CI et en préproduction.
- **Réserve G1 levée** : la réserve « 48 routes non versionnées » de P-11 l'est désormais (revue G1-03 : 79/79 routes). Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 11 Bloqué, 0 Implémenté, 127 En cours, 57 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : intégrer les autres lots d'achèvement un par un.

## Achèvement de Studio — mandat P-12, réconciliation, requalification — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@93a5c18` (BLOC-02, PR #323).

Ce qui a été fait :
- **Mandat d'achèvement consigné** (ADR-STUDIO-PILOTE-01 P-12). Les exclusions antérieures (DEC-15, mode IA de P-06, « hors pilote ») sont levées, et les décisions courantes sont listées avec leur justification.
- **Réconciliation des chiffres** : 205 obligations restantes, dont 119 issues du point 2 et 86 du rapprochement. Détail : [ACHEVEMENT-STUDIO](recettes/ACHEVEMENT-STUDIO.md).
- **Requalification par dépendances vérifiées** : J3, RISQ-03, 05, 06, 07, 09, 10, PASS-04, PIL-01 et A.1-08 passent à « Vérifié ».
- **Décisions inscrites** : REC-I-03 (lot I accepté pleinement) et MIG-COEX-07 (règle COEX-06) passent à « Accepté ». F.2-03 et F.3-01, closes jusque-là par les exclusions désormais levées, sont rouvertes.
- **Lots d'achèvement en cours** : PUB, CMD, OUT, REND, F, API, REG.

Compteurs recalculés du registre : à cette date 376 Vérifié, 59 Accepté, 11 Bloqué, 127 En cours, 57 À faire, 0 À définir ; 435 obligations sur 630 closes.

Prochaine action : intégrer les lots d'achèvement un par un (PR, CI verte, fusion), puis les décisions de P-12 qui restent à implémenter, puis le build candidat.

## BLOC-02 vérifié — les quatre éliminatoires de G4 contrôlés — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@933da19` (G1 franchie, PR #322).

Ce qui a été fait :
- **TEST-035 et BLOC-02 vérifiés.** Un compte du projet A ne peut faire tourner aucune tâche serveur sur le projet B : recalcul des booléens exacts, contrôle d'exigences, rapprochement des observations, relecture des modèles externes, composition des feuilles et dossiers.
  - Le refus ne fuit rien et n'écrit rien.
  - Des espions vérifient que le traitement ne tourne pas, et un témoin positif qu'il tourne pour une demande légitime.
  - Le test est éprouvé par 9 mutations.
- **Correctif.** Le noyau exact n'est plus chargé avant que le serveur ait relu les opérandes.
- **G4.** Ses quatre défauts éliminatoires (BLOC-01 à 04) sont désormais contrôlés en CI ([DOSSIER-G4](DOSSIER-G4.md)). G4 n'est pas franchie : le build candidat figé, l'installation de la phase B, la recette utilisateur réelle et les actes du maître d'ouvrage restent dus.

Compteurs recalculés du registre : à cette date 366 Vérifié, 59 Accepté, 11 Bloqué, 133 En cours, 61 À faire, 0 À définir ; 425 obligations sur 630 closes.

Prochaine action : PR de ce lot, CI verte, puis fusion. Ensuite, livrer ou faire déclarer hors pilote les fonctions absentes et les décisions du point 2. Les étapes de G4 qui reviennent à l'administrateur et au maître d'ouvrage sont décrites au §5 du dossier.

## Point 4 — porte G1 franchie, G4 instruite — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@bf775d9` (point 2 fusionné, PR #320).

Ce qui a été fait :
- **Revue G1-03 fonction par fonction**, générée et contrôlée par `apps/api/src/testing/revue-g1.test.ts`. Elle couvre 45 outils, 79 routes et 21 formats : chacun a un contrat vérifiable et au moins un test. Quatre lectures sans test fonctionnel en ont reçu un (`studio-lectures.preuves-g1.test.ts`). Écarts restants : 48 routes à contrat non versionné, et le relevé de performance, sans source de modèle (justifié). Rapport : [REVUE-G1-03](REVUE-G1-03.md).
- **Libellés de preuve contrôlés mot pour mot en CI** (`registre-libelles.test.ts`) : 68 réalignés au registre, et la fausse preuve REC-I-02 retirée.
- **G1 franchie avec réserves** : [ADR-STUDIO-PILOTE-01](../../continuity/decisions/ADR-STUDIO-PILOTE-01.md) P-11, G1-04 « Accepté », G1-03 « Vérifié ».
- **G4 instruite, non franchie** ([DOSSIER-G4](DOSSIER-G4.md)). BLOC-01, 03 et 04 sont vérifiés. Restent :
  - BLOC-02, partiel ;
  - le build candidat figé ;
  - l'installation de la phase B ;
  - la recette utilisateur réelle ;
  - les actes du maître d'ouvrage.

Compteurs recalculés du registre : à cette date 364 Vérifié, 59 Accepté, 11 Bloqué, 135 En cours, 61 À faire, 0 À définir ; 423 obligations sur 630 closes.

Prochaine action : PR de ce lot, puis CI verte et fusion. Ensuite, côté session cloud :
- recetter BLOC-02 (refus par une tâche serveur) ;
- livrer, ou faire déclarer hors pilote, les fonctions absentes et les décisions du point 2.

Les actes de G4 reviennent à l'administrateur (installation) et au maître d'ouvrage (recette réelle, Release).

## Point 2 — tests des preuves partielles ou réfutées — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@d87a82e` (lot F2 fusionné, PR #319).

Ce qui a été fait :
- **196 obligations reprises** par six groupes : 76 vérifiées par un test qui contrôle le critère exact (mutation comprise), 24 partielles, 35 décisions requises, 50 fonctions absentes, 9 mesures. Les 2 preuves documentaires ne sont pas retenues. Détail : [PREUVES-POINT2](recettes/PREUVES-POINT2-2026-10-25.md).
- **Défauts trouvés et corrigés** :
  - une publication diffusée pouvait être réécrite en base ; un déclencheur l'en empêche maintenant ;
  - un corps trop volumineux renvoyait 500 au lieu de 413 ;
  - des quantités d'unités différentes étaient additionnées ;
  - l'historique local était tronqué sans le dire ;
  - aucune sortie du plein écran n'était visible ;
  - une écriture de commandes sans variante n'était pas refusée explicitement ;
  - le schéma Drizzle n'était pas aligné sur `init.sql`.
- **Recettes de preuves et recettes Studio auparavant hors CI**, désormais branchées : `studio-preuves-a`, `-b`, `-c`, `-d1`, `-d2`, `-e`, `studio-visualisation`, `studio-exigences`. Les 22 recettes concernées passent sur base neuve (1 642 contrôles).
- **Écarts du registre relevés** : 57 libellés introuvables ; 92 obligations « Vérifié » sans preuve par test ; 577 preuves sans commit ni environnement. À traiter avant G1.

Compteurs recalculés du registre : à cette date 360 Vérifié, 58 Accepté, 11 Bloqué, 140 En cours, 61 À faire, 0 À définir ; 418 obligations sur 630 closes.

Prochaine action : PR de ce lot, puis CI verte et fusion. Ensuite instruire G1 puis G4 sur leurs critères (point 4), en commençant par les écarts du registre.

## Lot F2 — noyau exact — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@12abdb2` (lots F3, F4, F5 fusionnés, PR #318 ; GeoData #315).

Ce qui a été fait :
- **Booléens exacts** (union, différence, intersection) par le noyau exact, dans un Worker à la demande. Le serveur fait autorité, et les opérandes sont conservés (R15).
- **Garanties du calcul.**
  - Un aperçu reste provisoire et n'est jamais engagé.
  - Un résultat calculé sur une ancienne révision est marqué périmé.
  - Une panne du Worker n'altère pas le document, et la relance est contrôlée.
- **Suivi et licence.**
  - Le chargement du WASM est suivi.
  - La licence de l'artefact distribué est contrôlée en CI.
  - Des espions prouvent que le Manager ne calcule aucune géométrie.
- **Recette `studio-exact`**, en CI et en préproduction. Détail : [lots de fonctions](recettes/LOTS-FONCTIONS-2026-10-25.md).
- **Vérifiés** : TEST-014, TEST-015, TR-EX-032, TR-EX-058, TR-EX-096.
- **Partiel** : TR-EX-062, car les allocations internes au WASM ne sont pas exposées.

Compteurs recalculés du registre : à cette date 284 Vérifié, 58 Accepté, 11 Bloqué, 189 En cours, 88 À faire, 0 À définir ; 342 obligations sur 630 closes.

Prochaine action : PR de ce lot, CI verte, puis fusion. Ensuite intégrer le point 2 (six groupes en cours), puis prononcer G1 et G4 sur leurs critères.

## Lots F3, F4 et F5 — échanges, collaboration, rendu — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@4377815` (lot F1 fusionné, PR #317).

Ce qui a été fait :
- **F3 — échanges.**
  - Import IFC avec rapport de pertes et état « non natif » explicite (l'import DXF garde aussi ses entités inconnues).
  - Modèle externe déclaré, comparé, puis accepté ou refusé par un rôle habilité.
- **F4 — collaboration.**
  - Délégation d'approbation auditée, revérifiée par le serveur à chaque emploi.
  - Rapprochement automatique des observations.
  - Journal de corrélation `commandId` / `jobId`, sans secret ni géométrie.
  - Contrôles de traçabilité EX-100 à 104 sur les données réelles. Leurs écarts sont publiés dans [TRACABILITE-EX.md](../../ai-team/reports/claude-f4-tracabilite/TRACABILITE-EX.md).
- **F5 — rendu et index.**
  - Index spatial incrémental.
  - Dégradation sûre de la vue 3D sous charge.
  - Comparaison SVG / Canvas / GPU (DEC-08 confirmée).
  - Inventaire des types 3D avancés, annoncés « Non disponible ».
- **Recettes `studio-echanges`, `studio-publication`, `studio-observations` et `studio-rendu`** (nouvelle, en CI et en préproduction). Détail et limites : [lots de fonctions](recettes/LOTS-FONCTIONS-2026-10-25.md).
- **13 obligations vérifiées** : TEST-028, TR-EX-066, TR-EX-085, 086, 095, 100, 102, 103, 104, C.1-05, TR-EX-057, TEST-025, A.3-08.

Compteurs recalculés du registre : à cette date 279 Vérifié, 58 Accepté, 11 Bloqué, 194 En cours, 88 À faire, 0 À définir ; 337 obligations sur 630 closes.

Prochaine action : PR de ces lots, CI verte, puis fusion. Ensuite F2 (noyau exact), le point 2 (tests des preuves partielles), puis G1 et G4.

## Lot F1 — géométrie 3D — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@cb9e4be` (phase B fusionnée, PR #316).

Ce qui a été fait :
- **Direction d'extrusion.** L'extrusion 2D va vers `+z` ou `-z` ; un prisme suit un vecteur saisi. La direction est demandée, jamais proposée d'office.
- **Relations explicites du prisme à sa polyligne source.** Trois relations : « référence liée » (recalcul dans la même révision, ou « à résoudre »), « associé » et « copie indépendante ».
- **Édition de faces.** Pousser ou tirer une face, pivoter un solide.
- **Division de face cotée**, avec réattachement prouvé des cotes, ou « à résoudre ».
- **Preuves.** Recette `studio-faces` (CI et préproduction) et tests `f1-geometrie.test.ts`. Détail : [lots de fonctions](recettes/LOTS-FONCTIONS-2026-10-25.md).
- **Vérifiés** : TEST-002, TEST-005, TEST-006, TEST-007, A.4-02, A.4-07, TR-EX-006.
- **Partiels** : A.3-03 (pas de rotation horizontale ni d'échelle 3D) et TR-EX-005 (pas d'édition de groupe).

Compteurs recalculés du registre : à cette date 266 Vérifié, 58 Accepté, 11 Bloqué, 204 En cours, 91 À faire, 0 À définir ; 324 obligations sur 630 closes.

Prochaine action : lots F3 (IFC, modèle externe), F4 (délégation, observations, traçabilité), F2 (noyau exact) et F5 (rendu, index), puis le point 2 (tests des preuves partielles), puis G1 et G4.

## Phase B de production livrée côté dépôt — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@44c6ef4`. Ordre demandé par le maître d'ouvrage : lots de fonctions (point 3), tests des preuves partielles (point 2), portes G1 puis G4 (point 4) ; en parallèle, phase B.

Ce qui a été fait :
- **`deploy/prod/fadi-prod-auto`**, ses unités systemd, son installateur à empreintes et 121 contrôles à doubles (`deploy/prod/tests/run.sh`, joués en CI). Parmi eux : l'échec simulé de chaque sonde, avec retour à l'image précédente sans restauration de la base, et la sauvegarde non vérifiée, qui bloque tout redémarrage. Recette sur le VPS : [`docs/deploiement-automatique-recette-phase-b.md`](../../deploiement-automatique-recette-phase-b.md).
- [DOSSIER-G4.md](DOSSIER-G4.md) §4 mis à jour : scripts livrés, installation et recette sur le VPS restantes (administrateur).

Compteurs recalculés du registre : à cette date 259 Vérifié, 58 Accepté, 11 Bloqué, 210 En cours, 92 À faire, 0 À définir ; 317 obligations sur 630 closes (inchangés : les obligations R restent bloquées tant que le service n'est ni installé ni recetté sur le VPS).

Prochaine action : lots F1 (géométrie 3D), F3 (import IFC, modèle externe) et F4 (délégation, observations, traçabilité) en cours ; puis F2 (noyau exact), F5 (rendu, index), point 2, et G1 puis G4.

## Rapprochement complet et compléments — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@4e026ac`. Le maître d'ouvrage délègue aussi ses propres tâches : « Exécute tout ce qui reste à faire ».

Ce qui a été fait :
- **Rapprochement des 523 obligations ouvertes**, en 10 lots, puis **contre-vérification indépendante** des 217 verdicts positifs : 153 confirmés, 64 réfutés. Seuls les confirmés sont promus. Chaque obligation restante porte dans sa `suite` le manque exact.
- **Décisions** P-08 (les 16 « À définir »), P-09 (COEX-01, ADR-05, OPS-03, SRC-06, ROUTE-09, COEX-03 à 06) et P-10 (premier usage du groupe de Workers) dans [ADR-STUDIO-PILOTE-01](../../continuity/decisions/ADR-STUDIO-PILOTE-01.md).
- **Défauts trouvés et corrigés** : deux fuites de mémoire de la vue 3D. three.js abonne chaque moteur de rendu à sa table DFG partagée sans le désabonner ; l'écouteur clavier des contrôles de caméra reste accroché au `document` après la fermeture. Recette `studio-memoire` (TEST-037) ajoutée à la CI.
- **Tests ajoutés** : TEST-003, 010, 012, 016, 018, 021, 022, 024 (vérifiés) ; TEST-002, 011, 027, 035 (partiels, le manque est noté).
- **Documents** : [DOSSIER-PILOTE.md](DOSSIER-PILOTE.md) (34 sections), [DOSSIER-G4.md](DOSSIER-G4.md) (G4 instruite, **non franchie**), [recette déléguée](recettes/RECETTE-DELEGUEE-2026-10-25.md) des trois parcours (A conforme ; B et C conformes au guide avec réserves).

Preuves d'exécution :
- les 22 recettes Studio passent sur une base jetable, dont `studio-memoire`. La navigation a échoué une fois, sous la charge des tests unitaires joués en parallèle, puis passé seule (278 contrôles) ;
- typecheck, tests des espaces de travail et garde-fou de base : tous réussis.

Compteurs recalculés du registre : à cette date 259 Vérifié, 58 Accepté, 11 Bloqué, 210 En cours, 92 À faire, 0 À définir ; 317 obligations sur 630 closes.

Ce qui reste, et pourquoi :
- 9 obligations R : G4 non franchie, phase B de production (`fadi-prod-auto`) absente du dépôt, Release réservée au maître d'ouvrage ;
- TEST-032 et TEST-033 : fonctions IA et MCP absentes ;
- les autres obligations ouvertes portent sur des fonctions absentes, des mesures sur appareil réel, des données réelles (exclues de la délégation) ou des portes G1 à G4.

Prochaine action : PR de ce lot, puis CI verte et fusion. Ensuite, par lots de produit, construire les fonctions absentes que le dossier G4 recense, prononcer G1, et livrer la phase B de production. Les tâches qui exigent des données réelles ou une Release restent au maître d'ouvrage.

## Pilote Studio — décisions déléguées et recette — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@3e992b6`. Le maître d'ouvrage a accordé la délégation totale pour ses décisions sur Studio. Elles sont consignées dans [ADR-STUDIO-PILOTE-01](../../continuity/decisions/ADR-STUDIO-PILOTE-01.md) :
- responsabilités RESP-01 à 05 et CAD-DEC-02/03 : une seule personne habilitée, le maître d'ouvrage ;
- ADR-STUDIO-NAV-01 acceptée, option A (ADR-03) ;
- DEC-01 à DEC-18 arbitrées selon [DEC-OUVERTES-PILOTE.md](DEC-OUVERTES-PILOTE.md), dont DEC-15 (extensions et MCP) exclue du pilote ;
- POC et sous-ensemble du pilote autorisés (G2-02, G3-01, G3-04).

Recette ([RECETTE-PILOTE-2026-10-25.md](recettes/RECETTE-PILOTE-2026-10-25.md)) : les 21 recettes Studio de la CI, rejouées sur une base PostGIS jetable, donnent 1 435 contrôles réussis et 0 échec. La CI de `main` est verte sur le même commit (exécution 40192137528).

Compteurs recalculés du registre : compteurs de ce point d'étape (historique) : 16 à définir, 205 à faire, 291 en cours, 11 bloquées, 74 vérifiées, 33 acceptées ; P630 valait alors 107 sur 630. Détail :
- 27 obligations vérifiées par recette : NAV-001 à 009, 15 scénarios TEST, REC-I-02, REC-A-03, REC-C-03. NAV-008 a été vérifié après correction d'un défaut : « Réessayer » ne relançait aucun téléchargement après une panne du moteur de la planche ;
- 31 acceptations par décision (P-06 ajoute F.2-03 et F.3-01) ;
- 189 obligations bloquées par les seules décisions requalifiées « À faire » ;
- 19 scénarios TEST « En cours » avec une preuve partielle ;
- 11 obligations restent bloquées :
  - 9 obligations R attendent la recette utilisateur du maître d'ouvrage ([guide](recettes/RECETTE-UTILISATEUR-PILOTE.md)), puis G4, puis sa Release (P-07) ;
  - TEST-032 et TEST-033 recettent des fonctions absentes (illustration IA, adaptateur MCP).

Ce compteur n'est pas un taux de développement. G1 à G4 ne sont pas acceptées, aucune case source n'est cochée, et les appareils physiques et le GPU réel restent non évalués.

Prochaine action : le maître d'ouvrage joue la recette utilisateur (guide). En parallèle, compléter les 19 scénarios TEST partiels, en commençant par les manques du parcours A (TEST-010, 011, 012), puis instruire G1 à partir des preuves jointes. La production reste réservée au maître d'ouvrage.

## Décisions DEC ouvertes — 25 octobre 2026

Branche `ccr-187fd2e6-08dk6e`, base `main@3e992b6`. [DEC-OUVERTES-PILOTE.md](DEC-OUVERTES-PILOTE.md) prépare l'arbitrage de DEC-01 à DEC-18 : options du dossier, état du code, recommandation et parcours pilote concerné. Ce sont des recommandations, pas des décisions.

Prochaine action : soumettre le document au maître d'ouvrage dans #166. Ordre proposé : (1) nommer RESP-01 à 05 ; (2) arbitrer DEC-03, 01, 16, 12, 08, 09 et le report DEC-15 ; (3) fixer les appareils de DEC-13 ; (4) autoriser POC-CONTEXTE, POC-2D et POC-PUBLICATION, puis jouer NAV-001 à 009 et TEST-001. Ne promouvoir aucune obligation sans preuve.

## Dépôt du plan Axes — 25 octobre 2026

Tâche documentaire [#294](https://github.com/RachEma-ux/Fadi/issues/294), branche `docs/294-axes-implementation-plan`, base `0ff0638c3f6781bb94fce9b22c82c69c7ed7083e`. Le [plan d’implémentation Axes v1.0](Fadi-Concept-Axes%20Pan.md) est ajouté avec le nom demandé et le contenu du fichier remis à l’utilisateur : 12 lots AXE-00 à AXE-11, quatre phases et 20 scénarios AX01–AX20. Il complète la paire de concepts sans la remplacer.

Prochaine action : ouvrir la PR liée à #294 et vérifier son HEAD, son diff et ses checks. La demande présente autorise le dépôt du fichier ; elle ne lance pas l’implémentation. Si celle-ci est ensuite demandée, commencer par AXE-00, rechercher le suivi existant et revalider le dépôt. Les checkpoints antérieurs ci-dessous restent historiques ; ne pas reprendre leurs anciennes instructions de fusion comme un mandat actuel.

## Complément documentaire Axes — 23 octobre 2026

Tâche bornée [#260](https://github.com/RachEma-ux/Fadi/issues/260), branche `docs/260-axes-concept`, base vérifiée `516e2f747c15d84f8c589e5271c015e929dc37e4`. Le concept Axes v1.0 est proposé pour validation dans [la paire MD/DOCX](../../../Fadi%20Concept/README.md). Il formalise la barre d’outils, les repères et plans de travail, les origines de composants, la persistance, les limites de recherche et 20 scénarios de recette futurs.

Vérification documentaire : mêmes 356 blocs de contenu et 25 liens dans les deux formats ; titre et version concordants ; rendu Word de 13 pages contrôlé visuellement ; trois empreintes d’archives sources vérifiées. Ce contrôle ne constitue pas une recette de Fadi. L’accès navigateur au Sandbox a échoué ; les constats applicatifs reposent sur le code épinglé. Aucun test applicatif, changement de code, migration, déploiement ou modification du registre des 630 obligations dans ce lot.

Prochaine action : retrouver la PR liée à #260, vérifier son HEAD, ses fichiers et ses checks actuels, puis revoir le concept. Ne pas relancer les anciennes instructions de fusion ci-dessous. Toute mise en œuvre devra faire l’objet d’un lot cadré et d’une recette propre ; aucune acceptation des scénarios Axes n’est acquise.

## Checkpoint courant — 21 octobre 2026

Référence examinée : `main@78e9f4a89e9634189c3bd4fb9ed82576eafe2a64` (#222), après consolidation #209. Le code porte les quatre domaines Studio et les lots Sandbox 1–6 ; les anciennes instructions de fusion #181 ci-dessous sont historiques, plus une action à exécuter. La branche corrective de cet audit traite sauvegarde locale, cohérence des compteurs et nettoyage de la branche d'exploitation.

Compteurs du registre au 21 octobre (historique, remplacés le 25 octobre) : 22 à définir, 58 à faire, 292 en cours, 209 bloquées, 47 vérifiées, 2 acceptées ; P630 valait alors 49 sur 630 ; ce compteur documentaire/cadrage n'est pas un pourcentage du logiciel livré. PDEV reste non défini. Aucune tâche du registre n'a été promue à partir de la seule présence de code.

Preuves actuelles : sources au SHA ci-dessus ; vérification locale de l'audit : types, frontières, isolation, structure de continuité et affectation 630/630 réussis. Le contrôle `tableau_registre.py --controle` est réparé et ajouté à la CI par ce correctif. Résultats finaux de la branche et liens vers les exécutions : PR du correctif, à vérifier au SHA exact.

Prochaine action : terminer la CI du correctif, contrôler les trois parcours de Studio selon `docs/continuity/AUDIT-REMEDIATION-2026-10-21.md`, puis valider les scénarios métier. L'activation des checks requis nécessite une connexion administrateur ; ni une proposition JSON ni une CI verte ne prouvent son activation. L'installation du minuteur VPS, la version réellement servie et une restauration réelle ne sont pas attestées par cet audit GitHub. Les fonctions IA annoncées indisponibles restent indisponibles ; aucune conformité complète G1–G4 n'est déduite.

## Archive — checkpoint du 18 octobre 2026

Les faits et restrictions ci-dessous sont conservés pour traçabilité de cette ancienne mission. Ils ne décrivent pas l'état courant de main et ne constituent pas une nouvelle instruction de fusion ou de déploiement.


Mis à jour : 2026-10-18 (UTC).

## Point de reprise

Autorisation du propriétaire : fusionner #181. Le candidat reprend `main@050e1d46` (#172 documentaire fusionnée pendant les contrôles), conserve les registres et intègre les commits de garde DB déjà présents dans la tranche testée. Les PR #178–#180 ne sont pas fusionnées cumulativement ; leurs apports restent à raccorder à un seul socle. Aucune opération de production autorisée.

Reprendre [PR #181](https://github.com/RachEma-ux/Fadi/pull/181), branche `feat/156-studio-v1`, cible `main`, garde DB `9b34dca` / #169 incluse dans son historique. Priorité : parcours réel Studio 2D ; ne pas recommencer les inventaires de #172/149709e. Le SHA de ce fichier porte le checkpoint courant.

## Dernier état vérifié

Au code `3b7fb25d2ae8f78682c09cad5b935f0937dae4a5`, recette sur PostGIS neuf : 44 contrôles initiaux, 5 après redémarrage API/DB sur le même volume et 3 de non-régression réussis. Révision et géométrie exactes conservées ; conflits, permissions et rejeux vérifiés. Le profil neuf corrigé a été exercé intégralement ; les changements suivants concernent ce checkpoint et une fin de fichier de recette, sans changement de comportement applicatif. Acceptation utilisateur non acquise.

## Prochaine action

1. Coordonner le socle unique avec les PR concurrentes #178/#179/#180 (créées pendant ce développement) : tables/routes différentes, aucune fusion cumulative ; réutiliser les composants retenus après arbitrage #166. Continuer les vérifications indépendantes.
2. Lire les nouvelles réponses #166 et contrôler HEAD/PR #181 et sa CI exacte ; fusion de #181 autorisée par le propriétaire, à effectuer après CI du candidat réconcilié.
3. Si une anomalie de cette tranche apparaît, reproduire sur son profil jetable, corriger le code concerné et rejouer la recette. A0 reste propriétaire des fichiers de continuité ; ne pas écrire concurremment navigation, schéma, commandes ou workflows.
4. Faire constater le parcours au propriétaire. Toute ouverture d'accès distant/public requiert un périmètre explicite ; aucun tunnel n'est configuré. Préparer le prochain incrément de code à partir des références existantes, sans nouveau rapport général.

## Tests et preuves

Commande pour une **nouvelle session** après installation et build : `python3 scripts/validation/studio-v1-functional.py --keep-running`. Le script crée sa propre base vide et son propre rôle, atteste la cible, applique le SQL Studio épinglé et exécute UI/API → redémarrage → réouverture → Parcours/Atelier. Les rapports `report-*.json` et captures sont publiés en artifacts CI ; les manifests, mots de passe et comptes de recette restent privés. Les preuves locales sont dans le dossier ignoré `work/studio-v1-proof/`, avec SHA et version du navigateur.

TypeScript/builds passent. Les tests purs/web et 138 tests simulés DB/orchestration passent. Ne pas lancer `npm test` global ni les tests API historiques : leur registre de confiance DB1/2 reste fermé ; ce profil de serveur réel autorisé ne prétend pas résoudre DB3. Ne jamais appeler le migrateur historique ou `MIGRATE_ON_START=1` pour cette recette.

## Risques et blocages

Le premier lancement a révélé un oracle SVG de hauteur nulle puis une icône manquante ; les coordonnées et le tracé visible sont désormais contrôlés et les erreurs navigateur absentes. Le port Docker éphémère changeait au restart : le préflight a refusé la connexion ; futurs profils à port fixe et réattestation du même conteneur/volume/DB ont permis la recette complète. Pas de blocage applicatif connu dans ce lot ; le reste du pilote Studio et la recette métier complète restent ouverts.

## Arrêt sûr

Seuls les processus/ressources créés et identifiés par le profil peuvent être arrêtés. La base locale et son volume ont été conservés pour inspection ; credentials en fichiers600 hors Git. Si l'état privé de session n'est plus accessible, le déclarer et recréer un profil neuf ; ne pas inventer une récupération. Conserver #169/#172/#181 et les décisions historiques ; aucun push direct main, administration, migration sur cible existante, suppression de données ou production. La fusion autorisée passe par #181 et les protections GitHub effectives.


- 2026-11-26 (lot Design L6b) : libellé I.5-02 du registre (`task-register.json`) aligné sur la recette `studio-preuves-d1.mjs` ; le rail place GeoData entre Studio et Collaboration. Aucun autre changement Studio.
- 2026-11-26 (menu Studio, capture de référence du maître d'ouvrage) : sous-menu de la barre latérale réordonné — Console (entrée du sous-menu, masquée avec lui), 01 à 04, « Choisir une étude » (icône document), trait de fin ; ligne « Accueil Studio » retirée (l'accueil reste l'entrée « Studio », `/studio`) ; chevron ˅/˄. Recettes `studio-navigation.mjs` et `studio-preuves-d1.mjs` (I.5-02) et libellés du registre alignés. Captures : `captures/menu-studio/`.
- 2026-11-27 (demande du maître d'ouvrage) : rail du bureau, Collaboration remonte sous Studio dans la navigation principale et GeoData ouvre le groupe secondaire ; barre du bas et feuille « Plus » inchangées. Recettes parcours-scenario (R11) et studio-preuves-d1 (I.5-02) alignées.

Pour la revue de MOTEUR_3D-03 (#691), contrôler les preuves actives du registre et les tests picking/GPU dans le noyau. La scène incrémentale et les intitulés des cas restent inchangés.

- 2026-12-22 (pile Studio 05, PR #896) : matrice d’échanges révision 16 — export HTML d’une publication Studio 05 depuis Livrer (`natif-studio05-publication-html`, export seul) ; routes des résultats Studio 05 renommées `routes/analyse-sites-resultats.ts` (montées sous `/studio05/api`, hors de la revue G1-03 des routes `/projects/:projectId/studio`) ; `REVUE-G1-03.md` et `MATRICE-ECHANGES.md` régénérés. Aucun autre changement Studio.

- 2026-12-25 : espaces déclarés de P.118 repris en données de source (`architecture/locaux-source.ts`, conversion 7, matrice révision 19). Reste ouvert : aucun lien vers les tracés n'est écrit dans le document, seulement au rapport ; l'export IFC de Studio n'écrit pas d'IfcSpace pour un espace sans contour.
