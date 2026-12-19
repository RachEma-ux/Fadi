# Design Source · SRC-6b · Essais sur données réelles

État du 7 décembre 2026. Les quatre scénarios du §10 sont préparés. Aucun essai réel n'a été joué. La porte M est visée. La porte Q de SRC-6a, PR-S5, les capacités SRC-4 nécessaires et l'accès au banc autorisé restent à vérifier avant exécution. [Visa M](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474088777) · [Concept V4.2, §10](https://github.com/RachEma-ux/Fadi/blob/9e9228d5/analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md#10-sc%C3%A9narios-dusage-de-r%C3%A9f%C3%A9rence) · [Dossier SRC-6a](../../../geodata/sources/references/src-6a-qualification.json)

## Conditions de recette

Pour chaque essai, consigner la date et l'heure, le SHA du banc Source, le navigateur, le territoire et sa version, la source et son édition, l'usage autorisé, le mode, les actions, l'attendu, le constat et la référence de la preuve. Les verdicts sont « joué conforme », « joué avec écart » ou « non joué ». Pour un cas non joué, consigner la cause et la condition de reprise.

Exercer les quatre blocs de Source sur la carte existante. Relever les appels réseau déclenchés par la consultation, la sélection, les zooms et les déplacements. Une acquisition ou publication implicite constitue un écart. Une fiche documentaire peut rester visible avec le motif « non qualifié ». Seules les versions qualifiées pour l'usage et le territoire testés alimentent les modes de présentation.

Le banc reste à identifier et à autoriser. Les lectures archivées, les tests en mémoire et les captures de la maquette documentent leurs propres conditions. Le P.118 réel requiert l'original privé autorisé, accessible via le canal privé du projet. La recette locale existante charge l'exemple du dépôt dans une base jetable. Les géométries, réponses et captures privées restent dans le canal autorisé. [Recette locale P.118](../../../../apps/web/e2e/geodata-diagramme-p118.mjs)

## Récapitulatif

| Scénario | Verdict au 7 décembre 2026 | Condition de reprise |
|---|---|---|
| 10.1 Altimétrie du Bloc et de la Parcelle | Non joué | Porte Q pour l'usage territorial du GLO-90, disponibilité du contexte Bloc et d'un rattachement parcellaire attesté, banc PR-S5. |
| 10.2 Population et habitat | Non joué | HCP RGPH 2024 qualifié et commune appariée, modes disponibles sur le banc, édition WorldPop qualifiée pour le volet comparatif. |
| 10.3 Marché immobilier | Non joué | FeenWay Casablanca et droits de consultation vérifiés pour l'édition archivée. Seconde édition qualifiée pour la comparaison. |
| 10.4 Équipements et mobilité | Non joué | Territoire autorisé et versions qualifiées des produits effectivement disponibles. |

## 10.1 · Altimétrie du Bloc et de la Parcelle

1. Choisir le Bloc. Ouvrir la Parcelle si le rattachement est attesté. Relever le motif lorsqu'aucun Bloc ou rattachement qualifié n'est disponible.
2. Ouvrir Topographie, distinguer MNT et MNS et comparer le contenu des fiches et leurs versions. Relever la grille effectivement livrée du GLO-90, 0,01° (environ 1,1 km), et la réserve propre à cette édition dans « Qualification à faire ». Vérifier que la colonne Droits présente le jeu du registre, avec « non qualifié » pour un droit inconnu.
3. Retenir la version pour l'usage territorial autorisé si elle est disponible. Zoomer puis déplacer la carte existante. Vérifier les cellules valides, les lacunes et le maintien de la résolution, puis la trace réseau. Pour une parcelle, vérifier le refus du calcul avec la grille GLO-90 et l'indication du besoin d'une acquisition qualifiée ou d'un levé. La consultation de cette indication ne déclenche aucune acquisition.
4. Examiner Profil et 3D. Une grille inadaptée ou une entrée non autorisée désactive le mode concerné avec son motif. Le raccord réel 3D dépend de SRC-4d et A10. Si P.118 ne peut être joué avec son original privé, l'indiquer avec son motif.

Preuves à joindre. Captures fiche et état des modes, référence d'édition, comparaison MNT/MNS si les deux produits sont qualifiés, relevé de requêtes. [Fiche GLO-90](../../../geodata/sources/copernicus-dem-mar-altitude.json)

Constat. Non joué. La preuve locale du pas de la grille reste dans le dossier SRC-6a.

## 10.2 · Population et habitat

1. Croiser Familles Population et démographie, Nature officielle et Fournisseurs HCP. Ouvrir une commune appariée du RGPH 2024. Vérifier la distinction entre la provenance HCP des valeurs et le contour de rattachement.
2. Retenir la version HCP pour l'usage attesté. Comparer Carte et Tableau sur le même code, la période, les unités, les effectifs officiels et les ménages. Relever les quatre cas ci-dessous du côté de la description de source et de la jointure, puis consigner le mappage constaté sur la valeur livrée. Sur un Bloc dépourvu de statistique officielle, relever l'état sans total local.
3. Jouer Diagramme si SRC-4c est disponible. Comparer WorldPop seulement si l'édition exacte est qualifiée et rendue comme estimation, avec méthode, incertitude et limites propres. La population légale HCP conserve sa priorité dans son champ. Vérifier la séparation entre estimateur et effectif officiel, l'absence de double comptage et de somme de taux.

| Cas amont | Preuve d'archive | Mappage livré à vérifier sur le banc |
|---|---|---|
| Sans objet | `…` et `_`, respectivement 287 859 et 61 442 cellules | `sans-objet` |
| Indisponible | `.` dans 1 741 cellules, sur 15 lignes communales | `non-publiee` |
| Non publiée | `vide` dans 52 275 cellules, aucune chaîne vide dans ce CSV | `non-publiee` pour `vide` |
| Non appariée | Jointure territoriale, 11 contours sans valeur et 16 unités HCP sans contour | Vérifier le motif de jointure séparément des marqueurs CSV. |

Le même mappage livré couvre le point « indisponible » et le vide « non publiée ». L'essai rapproche le marqueur du CSV de la valeur livrée et relève la différence. La qualification n'infère aucun nouvel état d'affichage à partir du seul motif livré.

Preuves à joindre. Code, identifiants des éditions, concept et unité, marqueur d'archive et motif livré, preuves Carte/Tableau et Diagramme si disponible, motif pour tout mode ou édition indisponible. La requête de comptage d'archive est dans le dossier SRC-6a. [Fiche HCP](../../../geodata/sources/hcp-rgph2024-population-communes.json) · [Dossier de qualification](../../../geodata/sources/references/src-6a-qualification.json) · [Édition WorldPop archivée, candidate](../../../geodata/sources/worldpop-mar-population-2020.json)

Constat. Non joué. La revue SU-2 de WorldPop R2025A ne vaut pas qualification de l'édition 2020 archivée.

## 10.3 · Marché immobilier

1. Sélectionner Marché immobilier et Casablanca. Ouvrir l'édition FeenWay, contrôler la date, la période et l'origine des chiffres dans la fiche, puis comparer les lignes d'après le type de bien, l'usage vente ou location et l'unité.
2. Retenir les versions autorisées. Vérifier le contour communal pour les résultats de ville et l'affichage uniquement tabulaire des quartiers commerciaux dépourvus de limites publiées. Vérifier le libellé des prix demandés, et la distinction avec les transactions et les valeurs fiscales. L'agrégat FeenWay conserve ses propres effectifs d'annonces et ses fournisseurs amont restent séparés.
3. Comparer les éditions et le mode Série temporelle si une seconde édition qualifiée couvre des valeurs comparables et si SRC-4c est disponible. Relever le motif lorsque la série ne dispose que d'une date.

Preuves à joindre. Identifiants des versions, période, unité, tableau des quartiers, capture de la carte et motif du mode. L'Analyse Économique de Studio reste en dehors de cet essai Source. [Fiche FeenWay](../../../geodata/sources/feenway-barometre-casablanca.json)

Constat. Non joué. Une seule édition du baromètre est présente dans les archives vérifiées, datée du 30 octobre 2026. La comparaison temporelle reste non jouée tant que la seconde édition n'est pas qualifiée.

## 10.4 · Équipements et mobilité

1. Choisir un quartier ou Bloc dont le contour et le contexte sont autorisés. Croiser la famille Équipements/Mobilité, la Nature et les Fournisseurs. Vérifier l'édition, les droits, les données présentes et les limites déclarées avant de retenir les versions.
2. Superposer les versions autorisées sur la carte actuelle de Source. Examiner un rapprochement documenté par identité et critères, puis un doublon probable ou un rattachement manquant si le jeu en fournit. Distinguer horaires, géométries et réseaux. L'absence de point dans une base collaborative constitue une limite de couverture du jeu.

Preuves à joindre. Référence de territoire, identifiants de version, trace de sélection, capture des calques et motif du doublon ou du manque. Les services publics MTNRA et OpenStreetMap de Casablanca constituent un point de départ documentaire, à qualifier sur le banc avant usage. L'analyse métier d'accessibilité reste hors Source. [Fiche candidate MTNRA / OSM](../../../geodata/sources/services-publics-casablanca-settat-casablanca.json)

Constat. Non joué. Les produits, usages et territoire restent à confirmer sur le banc.
