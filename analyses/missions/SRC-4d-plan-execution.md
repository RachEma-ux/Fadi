# SRC-4d — Plan d’exécution visé

La base documentaire prescrite est `fe20e1eb5381832bfb766caa1806166becd2881f`. La base relevée et confirmée à l’ouverture du travail produit est `cc22d74c007633980b75650f89bc0805ed58c3b4` après #844. #844 a modifié l’hôte GeoData, son client, les traductions et la CI. Il n’a pas modifié `SourcePanel.tsx` ni la garde d’indépendance. SRC-4c-R4 a été remis pour revue et reste hors de cette tête main. Contrôler la composition avant intégration. Les constats initiaux ci-dessous ont été faits sur la base prescrite. [Mandat Claude](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893478219) · [#844](https://github.com/RachEma-ux/Fadi/pull/844)

Le visa du 20 décembre autorise d’abord le garde, les motifs et les témoins T2 à T4, avec remise partielle à 23 h 45 Zurich. Le canevas attend le rapport G1 à 22 h 30 et la preuve du reçu. Si le reçu manque, la livraison reste bornée au garde et le contrat surfacique relève de SRC-4e, distinct de cette branche. [Visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893926597) · [Décision du coordinateur](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893931142)

## Périmètre

Le bouton 3D conserve sa place dans la grille des six modes de Présentation. En état admissible, son activation monte un canevas WebGL2 dans ce bloc. La carte MapLibre de la page garde son montage, ses calques natifs et son état. Les commandes et transitions Source réutilisent `BlocPresentation`, `modesPresentationSource` et les références déjà relues par `SourcePanel`. La sortie du mode, la révocation d’une donnée ou le départ de Source libèrent le canevas 3D et ses ressources. Au retour, le territoire, les filtres, les références et la fiche restent ceux de Source. [Concept V4.2 §6.6 à §7.2](../concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md)

Le noyau commun de #839 fournit `maillerTerrain`, `CalqueRelief`, `LecteurScene3D` et `creerMoteurWebGl2`. L’adaptateur proposé prépare les données et gère leur cycle de vie côté GeoData. Il appelle ces primitives communes pour une grille admissible et conserve les géométries et matériaux entre les images. La caméra demande une image à `LecteurScene3D.rendre()`. Un changement de couleur met à jour le matériau et demande une image. Une nouvelle géométrie requiert un changement de référence, d’emprise attestée, de repère, de résolution qualifiée ou d’autorisation. Aucun contrat K1 de projet n’est créé pour Source. [A10 et noyau commun](https://github.com/RachEma-ux/Fadi/pull/839)

## Condition d’activation

| Source constatée sur la base | Preuve disponible et décision |
|---|---|
| Couples retenus relus par `SourcePanel` et catalogue `CoucheRecue` | `coucheId`, identifiant et empreinte de version, état, droits, emprise, provenance. À revalider pour la sélection en cours. Ces métadonnées seules ne décrivent pas une surface. |
| `terrainJeux`, `terrainPoint`, `terrainPlage`, statistiques | Catalogue, mesure ponctuelle, légende ou agrégats. Le point et les agrégats ne constituent pas un reçu surfacique. |
| `/terrain/tuiles` d’altitude, pente ou ombrage et courbes vectorielles | Le premier délivre un PNG de représentation, le second des isolignes. Aucune conversion de la couleur, interpolation surfacique à partir des courbes ou extrapolation des lacunes. |
| `POST /terrain/profil` avec version et empreinte | Reçu attesté pour les échantillons d’une ligne. A10 consomme des profils associés à un site et à un contrat K1 réels. Ces contrats et leurs révisions ne sont pas décrits par les références retenues dans Source. |
| Calques de bâti | La présence en carte ou d’une emprise 2D n’atteste pas une hauteur. Le bâti exige une géométrie 3D autorisée ou des cotes et une méthode d’extrusion attestées dans le repère du terrain. |

Avant activation, le raccord vérifie la concordance de la révision de sélection et du couple `(coucheId, versionId)`, de l’empreinte et du statut publié. Le reçu doit identifier le produit MNT ou MNS, le périmètre couvert, le repère horizontal et la référence verticale, l’unité, le pas ou la résolution, la provenance et l’attribution. Le droit de consultation doit être établi et le droit de calcul vérifié quand la préparation du maillage le requiert. Tout conflit, droit inconnu/refusé ou absence de référence verticale rend la contribution indisponible. Les cellules manquantes restent des lacunes. Le mode peut présenter un terrain admissible seul si le bâti est indisponible. Un MNS garde son identité de surface et ne devient pas un MNT ni une preuve de hauteur de bâtiment.

À ce stade, aucun reçu surfacique exploitable dans le périmètre n’a été établi. La commande reste **indisponible avec un motif en clair**. Pour lever cette condition, Codex A et le fil GeoData doivent présenter à Claude un témoin existant et autorisé couvrant le contrat ci-dessus. Si le rapport de G1 confirme l’absence de témoin, la livraison se borne à l’indisponibilité et l’étude du contrat numérique versionné relève du mandat séparé SRC-4e. Un test avec fixture synthétique d’un reçu positif permet de vérifier le raccord après visa. Il ne suffit pas à ouvrir le mode en production.

## Raccord après visa

1. Relever le catalogue publié, les versions effectivement relues et l’intégration de SRC-4c-R4. Partager avec B la jonction de `SourcePanel` et le comportement de sortie et de retour à la fiche. Confirmer avec Claude les fichiers autorisés et le sort du témoin réel.
2. Formaliser l’admissibilité GeoData. Lier le résultat à la révision courante, aux couples et empreintes exacts, au repère, à l’emprise, à la résolution et aux droits. Interrompre les tâches qui le permettent et écarter toute réponse tardive par identité de génération. Révoquer le résultat précédent dès l’invalidation. Aucun fetch depuis l’adaptateur ou le canevas et aucun accès réseau privé externe.
3. Si l’entrée est démontrée, raccorder le reçu au noyau et monter à la demande dans Présentation. Appliquer le pipeline partagé de maillage, de rendu et de libération. Relever le cas d’échec WebGL2 et faire revenir à un état lisible dans le même bloc. Garder la mise à jour de la caméra, de la taille du canevas et du matériau hors du calcul de la géométrie.
4. Vérifier le rendu FR/EN, le clavier, le tactile et les contrastes à 1 280 et 390 px. Source garde ses quatre blocs, sa carte et les six modes dans l’ordre V4.2. La maquette est un schéma de structure. Elle réserve le canevas conditionnel sans afficher de valeurs ni de surfaces fictives. [Maquette responsive dans #825](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893716786)
5. Passer les témoins et le cycle local dans l’ordre convenu. Faire relire l’identité et l’emprise des données, la non-recomputation, les transitions et le diff par C et B. Remettre les statuts détaillés à Claude dans #825 avant toute publication de branche.

## Fichiers soumis au visa

| Chemin | Motif et créneau |
|---|---|
| `analyses/missions/SRC-4d-mission.md`, `SRC-4d-plan-execution.md`, `SRC-4d-backlog.md` sous `analyses/missions/` | Premier commit documentaire. La maquette reste dans #825. |
| `apps/web/src/modules/geodata/panneaux/source/ModeTroisD.tsx`, `ModeTroisD.css`, `adaptateur-3d.ts`, `adaptateur-3d.test.ts` dans ce même dossier | Montage, statut et cycle de vie du canevas, adaptation des reçus et témoins purs. Les fichiers de rendu sont conditionnés par le visa et la disponibilité du contrat. |
| `apps/web/src/modules/geodata/panneaux/source/modes-presentation.ts`, `messages.ts` dans ce même dossier | Disponibilité et motifs en clair dans le registre existant. `BlocPresentation.tsx` reste le point de montage fourni. |
| `apps/web/src/modules/geodata/panneaux/SourcePanel.tsx` | Raccord minimal avec les références relues et le montage dans le bloc. Créneau de SRC-4d visé par Claude. Vérifier la compatibilité avec SRC-4c-R4 avant intégration. |
| `apps/web/src/lib/i18n/en.json` | Traductions des nouveaux textes. Fragment séparé. Créneau attribué par l’intégration avant toute publication. |
| `apps/web/e2e/geodata-source-3d.mjs` | Recette ciblée locale du lot. Proposer à SRC-7 la référence de cette preuve et le raccord CI dans son créneau. |

`PageGeoData.tsx`, `client.ts`, les routes et migrations API, `independance.test.ts`, le noyau partagé, `ci.yml` et `E2E_DEFAUT` ne font pas partie de la tranche proposée. Tout nouveau fetch exigerait une décision de périmètre et sa déclaration dans la garde, depuis le seul client GeoData. Le plan de référence réserve la CI de la mission à SRC-7. SRC-7 peut avancer après clôture de SRC-4c-R4 et attester le motif 3D courant pendant que le raccord attend sa preuve numérique. S’il faut inscrire directement la nouvelle recette, Claude attribue le créneau CI et l’ajout coordonné à `E2E_DEFAUT`.

## Recette et sortie

Le [backlog](SRC-4d-backlog.md) fixe les données d’entrée, les assertions et l’ordre des preuves. Exécuter `npm run build`, `npm run typecheck` et `npm test` dans cet ordre, puis `npm run build -w apps/api` si le modèle est modifié dans un mandat ultérieur. Comparer à main frais par fetch et merge sans commit en local, résoudre dans le périmètre et reprendre le cycle si nécessaire. Exécuter la recette du lot, la garde module `node scripts/check-module-deps.mjs`, `independance.test.ts` et les recettes GeoData existantes. Consigner les effectifs réels et les suites DB-3 séparément. Déclarer les échecs et tout contrôle injoignable avant toute annonce. La maquette aux deux largeurs et les tests de contrat ne valent pas preuve d’exécution de l’application.
