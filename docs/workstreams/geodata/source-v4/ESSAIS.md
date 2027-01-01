# Design Source · SRC-6b · Essais sur données réelles

État du 20 décembre 2026, relu sur `main` à `465f026c`. Les quatre scénarios du §10 restent préparés et non joués. Aucun résultat n'est présumé : un verdict autre que « non joué » exige une date et une preuve jointe. La porte M est visée. La porte Q de SRC-6a et l'accès au banc autorisé restent à obtenir avant exécution. [Visa M](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474088777) · [Concept V4.2, §10](https://github.com/RachEma-ux/Fadi/blob/9e9228d5/analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md#10-sc%C3%A9narios-dusage-de-r%C3%A9f%C3%A9rence) · [Dossier SRC-6a](../../../geodata/sources/references/src-6a-qualification.json)

## Base courante au 20 décembre 2026

Relevé sur `main` à `465f026c`, sans banc ni base. Ce relevé fixe ce que les essais peuvent exercer aujourd'hui.

- Les huit empreintes SHA-256 du dossier SRC-6a sont rejouées et concordent. Les comptages du CSV HCP sont retrouvés : 287 859 `…`, 61 442 `_`, 1 741 `.` sur 15 lignes, 52 275 `vide`, aucune chaîne vide.
- Le panneau Source monte ses quatre blocs : axes croisés (PR-S2), Qualification avec fiches donnée et fournisseur (PR-S3), Contexte territorial et niveau Bloc (PR-S4, #826), données retenues et présentation (PR-S5 #828, raccord SRC-5b). [Panneau Source](../../../../apps/web/src/modules/geodata/panneaux/SourcePanel.tsx)
- Le bloc Présentation offre les modes Carte et Tableau. Les quatre autres modes sont désactivés avec un motif fixe, quelles que soient les données retenues. [Modes](../../../../apps/web/src/modules/geodata/panneaux/source/modes-presentation.ts)

| Mode | Motif affiché sur la base courante |
|---|---|
| Diagramme | « Le panneau Source ne peut pas encore afficher de diagramme. » |
| Série temporelle | « Le panneau Source ne peut pas encore afficher de série temporelle. » |
| Profil | « Le panneau Source ne peut pas encore afficher de profil ou de coupe. » |
| 3D | Raccordé par SRC-4d, toujours désactivé faute de surface qualifiée : « Aucune donnée retenue consultable pour la 3D. » sans retenue consultable, « Aucune surface numérique qualifiée pour les données retenues. » sinon ; « Vérification des données retenues pour la 3D. » pendant la relecture, « Impossible de vérifier les données retenues pour la 3D. » si elle échoue ; « L’emprise de la donnée n’est pas connue : le relief à lire ne peut pas être délimité. » sans emprise lisible, « Le relief relié ne couvre pas la zone de la donnée. » lorsque le relief est ailleurs. |

- SRC-6c (`9ca3fd75`) a changé le mappage du marqueur `.` des tableaux HCP au niveau communal : il produit désormais `indisponible`, distinct de `non-publiee`. La migration 0058 élargit la contrainte en `NOT VALID`, sans réécrire les valeurs déjà publiées. Une édition publiée avant ce changement garde donc `non-publiee` pour ses points. Le script du niveau Royaume conserve `.` vers `non-publiee`. [Fiche HCP](../../../geodata/sources/hcp-rgph2024-population-communes.json) · [Préparation HCP](../../../../scripts/geodata/preparer_hcp.py) · [Migration 0058](../../../../apps/api/src/db/migrations/0058_geodata_motif_indisponible.sql)
- Les recettes existantes ne sont pas des essais réels : elles chargent des jeux synthétiques ou l'exemple du dépôt dans une base jetable. Elles vérifient seulement que l'écran exercé fonctionne. En CI, tranche `complements` : `geodata-source-axes.mjs`, `geodata-source-qualification.mjs`, `geodata-source-contexte.mjs`, `geodata-source-retenues.mjs` et `geodata-src6c.mjs`. Sur un poste, avec une base jetable et l'application démarrée : `BASE_URL=http://localhost:3001 DATABASE_URL=… GEODATA_AMORCAGE=1 OUT=atelier-captures/geodata-source-retenues node apps/web/e2e/geodata-source-retenues.mjs`. [Recette des retenues](../../../../apps/web/e2e/geodata-source-retenues.mjs) · [Recette SRC-6c](../../../../apps/web/e2e/geodata-src6c.mjs)

## Conditions de recette

Pour chaque essai, consigner la date et l'heure, le SHA du banc Source, le navigateur, le territoire et sa version, la source et son édition, l'usage autorisé, le mode, les actions, l'attendu, le constat et la référence de la preuve. Les verdicts sont « joué conforme », « joué avec écart » ou « non joué ». Pour un cas non joué, consigner la cause et la condition de reprise.

Exercer les quatre blocs de Source sur la carte existante. Relever les appels réseau déclenchés par la consultation, la sélection, les zooms et les déplacements. Une acquisition ou publication implicite constitue un écart. Une fiche documentaire peut rester visible avec le motif « non qualifié ». Seules les versions qualifiées pour l'usage et le territoire testés alimentent les modes de présentation.

Le banc reste à identifier et à autoriser. La préproduction n'est pas un banc d'essai pour ce lot. Un essai se joue à la main dans le navigateur du banc, avec la trace réseau ouverte. Il n'existe pas de commande qui le joue à la place de l'opérateur. Les lectures archivées, les tests en mémoire et les captures de la maquette documentent leurs propres conditions. Le P.118 réel requiert l'original privé autorisé, accessible via le canal privé du projet. La recette locale existante charge l'exemple du dépôt dans une base jetable. Les géométries, réponses et captures privées restent dans le canal autorisé. [Recette locale P.118](../../../../apps/web/e2e/geodata-diagramme-p118.mjs)

## Récapitulatif

| Scénario | Verdict au 20 décembre 2026 | Condition de reprise |
|---|---|---|
| 10.1 Altimétrie du Bloc et de la Parcelle | Non joué | Banc autorisé, porte Q pour l'usage territorial du GLO-90 et rattachement parcellaire attesté. Profil et 3D restent motivés sur la base courante. |
| 10.2 Population et habitat | Non joué | Banc autorisé, HCP RGPH 2024 qualifié et publié après SRC-6c, commune appariée. Diagramme reste motivé. Édition WorldPop qualifiée pour le volet comparatif. |
| 10.3 Marché immobilier | Non joué | Banc autorisé, FeenWay Casablanca et droits de consultation vérifiés pour l'édition archivée. Seconde édition qualifiée et mode Série temporelle pour la comparaison. |
| 10.4 Équipements et mobilité | Non joué | Banc autorisé, territoire autorisé et versions qualifiées des produits effectivement disponibles. |

## 10.1 · Altimétrie du Bloc et de la Parcelle

Préconditions. Banc autorisé et son SHA consignés, territoire avec contexte Bloc, édition GLO-90 qualifiée pour l'usage territorial (porte Q), rattachement parcellaire attesté pour le volet Parcelle.

1. Choisir le Bloc. Ouvrir la Parcelle si le rattachement est attesté. Relever le motif lorsqu'aucun Bloc ou rattachement qualifié n'est disponible.
2. Ouvrir Topographie, distinguer MNT et MNS et comparer le contenu des fiches et leurs versions. Relever la grille effectivement livrée du GLO-90, 0,01° (environ 1,1 km), et la réserve propre à cette édition dans « Qualification à faire ». Vérifier que la colonne Droits présente le jeu du registre, avec « non qualifié » pour un droit inconnu.
3. Retenir la version pour l'usage territorial autorisé si elle est disponible. Zoomer puis déplacer la carte existante. Vérifier les cellules valides, les lacunes et le maintien de la résolution, puis la trace réseau. Pour une parcelle, vérifier le refus du calcul avec la grille GLO-90 et l'indication du besoin d'une acquisition qualifiée ou d'un levé. La consultation de cette indication ne déclenche aucune acquisition.
4. Examiner Profil et 3D. Une grille inadaptée ou une entrée non autorisée désactive le mode concerné avec son motif. Le raccord réel 3D dépend de SRC-4d et A10. Si P.118 ne peut être joué avec son original privé, l'indiquer avec son motif.

Attendu sur la base courante. Fiches et rétention exerçables. Profil et 3D désactivés avec leurs motifs du tableau ci-dessus : l'essai relève ces motifs et ne conclut rien sur le raccord.

Preuves à joindre. Captures fiche et état des modes, référence d'édition, comparaison MNT/MNS si les deux produits sont qualifiés, relevé de requêtes. [Fiche GLO-90](../../../geodata/sources/copernicus-dem-mar-altitude.json)

Constat. Non joué. La preuve locale du pas de la grille reste dans le dossier SRC-6a.

## 10.2 · Population et habitat

Préconditions. Banc autorisé et son SHA consignés, édition HCP RGPH 2024 communale qualifiée pour l'usage et publiée après SRC-6c, commune appariée choisie. Relever la date de publication de l'édition, qui fixe le mappage attendu du point.

1. Croiser Familles Population et démographie, Nature officielle et Fournisseurs HCP. Ouvrir une commune appariée du RGPH 2024. Vérifier la distinction entre la provenance HCP des valeurs et le contour de rattachement.
2. Retenir la version HCP pour l'usage attesté. Comparer Carte et Tableau sur le même code, la période, les unités, les effectifs officiels et les ménages. Relever les quatre cas ci-dessous du côté de la description de source et de la jointure, puis consigner le mappage constaté sur la valeur livrée. Sur un Bloc dépourvu de statistique officielle, relever l'état sans total local.
3. Jouer Diagramme s'il est disponible sur le banc ; sur la base courante, relever son motif. Comparer WorldPop seulement si l'édition exacte est qualifiée et rendue comme estimation, avec méthode, incertitude et limites propres. La population légale HCP conserve sa priorité dans son champ. Vérifier la séparation entre estimateur et effectif officiel, l'absence de double comptage et de somme de taux.

| Cas amont | Preuve d'archive | Mappage livré à vérifier sur le banc |
|---|---|---|
| Sans objet | `…` et `_`, respectivement 287 859 et 61 442 cellules | `sans-objet` |
| Indisponible | `.` dans 1 741 cellules, sur 15 lignes communales | `indisponible` |
| Non publiée | `vide` dans 52 275 cellules, aucune chaîne vide dans ce CSV | `non-publiee` |
| Non appariée | Jointure territoriale, 11 contours sans valeur et 16 unités HCP sans contour | Vérifier le motif de jointure séparément des marqueurs CSV. |

Depuis SRC-6c, le mappage livré sépare le point « indisponible » du vide « non publiée », et le tableau affiche « Indisponible » et « Non publiée ». Une édition publiée avant SRC-6c porte encore `non-publiee` pour ses points : l'essai relève alors cet écart d'édition sans le corriger. L'essai rapproche le marqueur du CSV de la valeur livrée et relève toute différence. La qualification n'infère aucun nouvel état d'affichage à partir du seul motif livré.

Attendu sur la base courante. Carte et Tableau exerçables sur la commune retenue. Diagramme désactivé avec son motif.

Preuves à joindre. Code, identifiants des éditions, concept et unité, marqueur d'archive et motif livré, preuves Carte/Tableau et Diagramme si disponible, motif pour tout mode ou édition indisponible. La requête de comptage d'archive est dans le dossier SRC-6a. [Fiche HCP](../../../geodata/sources/hcp-rgph2024-population-communes.json) · [Dossier de qualification](../../../geodata/sources/references/src-6a-qualification.json) · [Édition WorldPop archivée, candidate](../../../geodata/sources/worldpop-mar-population-2020.json)

Constat. Non joué. La revue SU-2 de WorldPop R2025A ne vaut pas qualification de l'édition 2020 archivée.

## 10.3 · Marché immobilier

Préconditions. Banc autorisé et son SHA consignés, édition FeenWay Casablanca et droits de consultation vérifiés, contour communal de Casablanca disponible.

1. Sélectionner Marché immobilier et Casablanca. Ouvrir l'édition FeenWay, contrôler la date, la période et l'origine des chiffres dans la fiche, puis comparer les lignes d'après le type de bien, l'usage vente ou location et l'unité.
2. Retenir les versions autorisées. Vérifier le contour communal pour les résultats de ville et l'affichage uniquement tabulaire des quartiers commerciaux dépourvus de limites publiées. Vérifier le libellé des prix demandés, et la distinction avec les transactions et les valeurs fiscales. L'agrégat FeenWay conserve ses propres effectifs d'annonces et ses fournisseurs amont restent séparés.
3. Comparer les éditions et le mode Série temporelle si une seconde édition qualifiée couvre des valeurs comparables et si le mode est disponible sur le banc. Relever le motif lorsque la série ne dispose que d'une date.

Attendu sur la base courante. Tableau et Carte exerçables pour l'édition retenue. Série temporelle désactivée avec son motif.

Preuves à joindre. Identifiants des versions, période, unité, tableau des quartiers, capture de la carte et motif du mode. L'Analyse Économique de Studio reste en dehors de cet essai Source. [Fiche FeenWay](../../../geodata/sources/feenway-barometre-casablanca.json)

Constat. Non joué. Une seule édition du baromètre est présente dans les archives vérifiées, datée du 30 octobre 2026. La comparaison temporelle reste non jouée tant que la seconde édition n'est pas qualifiée.

## 10.4 · Équipements et mobilité

Préconditions. Banc autorisé et son SHA consignés, quartier ou Bloc dont le contour et le contexte sont autorisés, versions qualifiées des produits retenus.

1. Choisir un quartier ou Bloc dont le contour et le contexte sont autorisés. Croiser la famille Équipements/Mobilité, la Nature et les Fournisseurs. Vérifier l'édition, les droits, les données présentes et les limites déclarées avant de retenir les versions.
2. Superposer les versions autorisées sur la carte actuelle de Source. Examiner un rapprochement documenté par identité et critères, puis un doublon probable ou un rattachement manquant si le jeu en fournit. Distinguer horaires, géométries et réseaux. L'absence de point dans une base collaborative constitue une limite de couverture du jeu.

Attendu sur la base courante. Superposition sur la carte par le mode Carte, sans acquisition ni publication dans la trace réseau.

Preuves à joindre. Référence de territoire, identifiants de version, trace de sélection, capture des calques et motif du doublon ou du manque. Les services publics MTNRA et OpenStreetMap de Casablanca constituent un point de départ documentaire, à qualifier sur le banc avant usage. L'analyse métier d'accessibilité reste hors Source. [Fiche candidate MTNRA / OSM](../../../geodata/sources/services-publics-casablanca-settat-casablanca.json)

Constat. Non joué. Les produits, usages et territoire restent à confirmer sur le banc.
