# État ASP-L12, comparaison de scénarios

Mis à jour : 2026-12-22.

L’onglet Comparer relit la révision exacte de l’étude liée et présente la comparaison scellée avec elle : variantes, poids, repères de normalisation, preuves, contraintes dures, sensibilité et limites. Le calcul est pur (`packages/domain-model/src/studio05-comparaison.ts`). Le serveur lit et occulte les résultats selon les droits courants (`apps/api/src/lib/studio05-comparaison.ts`). Aucune migration.

Une donnée absente reste « Non évalué ». Une contrainte dure non respectée écarte la variante, qui reste visible avec sa mesure et son seuil. Le classement exige une base commune établie. Le modèle classe une variante sans contrainte déclarée, mais l’écran dit alors « Admissibilité : Non évaluée ». Il ne dit jamais « admissible » ni « conforme » : une contrainte tenue est « Respectée ». Les poids sont relatifs : chaque poids est divisé par le total déclaré, qui n’a pas à faire 100.

## Affichage (22.12)

Les sept sections sont pliées par défaut avec `SectionPliee.tsx`. Leur résumé donne d’abord ce qui échoue ou n’est pas évalué. Les cartes des variantes restent visibles. « Consulter les preuves » déplie la section visée et y place le focus. « Révision lue » paraît quand la révision relue diffère de celle du brouillon.

## Saisie des critères et des poids (22.12)

La section « Critères et poids » remplace « Paramètres de comparaison » et « Repères de normalisation ». Elle déclare l’intitulé d’un critère, son poids dans deux jeux et son repère de normalisation facultatif. Aucune valeur mesurée ne s’y saisit : un critère déclaré reste « Non évalué » tant qu’aucun résultat qualifié ne lui est relié. Un poids vide n’est pas zéro ; il est compté à part et aucune part n’est affichée. Un retrait s’annule jusqu’à l’enregistrement.

Une saisie modifiée s’enregistre en `studio.comparison-intent/2`, dont le critère porte un intitulé, une définition, ou les deux. Le format `/1` et ses sceaux se relisent sans changement, et une étude enregistrée sans toucher aux critères n’envoie pas la comparaison.

Limite : le brouillon JSON exporté ne contient pas les critères en cours de saisie.

## Mesures sur des variantes (22.12)

- **Étape 1, emprise couverte (0129).** L’administrateur GeoData déclare, à la publication, la zone que la source renseigne et ce qui la fonde. Rien par défaut.
- **Étape 2, mesure par variante (0130).** `POST /studio05/api/studies/:id/versions/:revision/mesures-variantes` reçoit les seules entrées : zone d’étude de la révision courante, variante (zone GeoData du compte), version exacte de couche. Le serveur mesure la part de la variante couverte par la couche (`emprise-couche-sur-variante`, révision 1) et écrit une ligne figée. La couverture est la part de la zone d’étude comprise dans l’emprise déclarée, ou nulle. Une variante qui sort de la zone d’étude est refusée. Un écart de bord de moins de 1,8 × 10⁻⁷ degré (2 cm), déduit de l’arrondi des sommets à 7 décimales, n’est ni un dépassement ni une lacune. Aucune représentation n’est créée : ce résultat ne se cite pas dans un récit.
- **Étape 3, autorité (sans migration).** À l’enregistrement d’une révision, `studio05-autorite-variantes.ts` cherche la mesure enregistrée de chaque variante, la recalcule, puis la scelle avec sa zone d’étude, sa version de couche, sa période et son emprise. Un critère sans mesure, une variante révisée ou supprimée, une valeur non reproduite ou une source qui ne renseigne pas toute la zone d’étude reste « Non évalué » avec son motif. Une comparaison scellée reste lisible après la révision d’une zone ; elle est occultée si un droit manque.
- **Étape 4, écran, précision et égalité (sans migration).** La section « Variantes » choisit jusqu’à trois zones GeoData du compte ; une zone révisée se signale et sa nouvelle révision n’est prise que sur demande. Un critère se relie à une couche publiée et qualifiée. « Enregistrer » lance d’abord les mesures sur la révision courante, puis crée la révision qui les scelle ; une mesure refusée garde son motif et n’empêche pas la révision. Si la zone d’étude vient d’être changée, les mesures attendent sa révision et l’écran invite à enregistrer de nouveau.
- **Précision.** Chaque mesure garde sa précision : 100 × 0,0079 m × contour de la variante / aire de la variante. Deux variantes dont l’écart de score reste dans leurs précisions réunies ne sont pas départagées. Cette relation n’est pas transitive : le rang est donc 1 plus le nombre de variantes nettement meilleures. Deux variantes nettement distinctes n’ont donc jamais le même rang.
- Une comparaison scellée n’est jamais recalculée d’office. Quand une de ses zones est révisée ou retirée ensuite, l’écran le dit avec la révision qui a servi (décision du coordinateur, 22.12). « Comparer avec la zone actuelle » enregistre une nouvelle révision avec les zones courantes des variantes. Si la zone d’étude elle-même a changé, elle se reprend d’abord dans Cadrer.
- La définition complète de la méthode est `definitionRatioVariante` (`apps/api/src/lib/geodata/ratio-variante.ts`). `GET /studio05/api/methodes-comparaison` dit à l’écran quelles méthodes sont admises ; sinon il affiche « Méthode indisponible ».
- `METHODES_ADMISES` contient la seule méthode admise, `emprise-couche-sur-variante/1` : [décision et limites](ADMISSION.md). Chaque ajout suit une décision écrite.
- Le contexte de site n’admet qu’une zone par rôle. Les variantes sont donc portées par l’intention de comparaison, avec l’identifiant et la révision de leur zone.

## Preuves

Contrôle des types, tests unitaires du modèle, de l’API et du web, et recette Chromium `studio05-analyse-sites.mjs` en français et en anglais à 1280 et 390 px, avec un service HTTP de recette. En local, la recette a été jouée sans le contrôle du repère Globe à 360 px, dont l’écart local est connu ; la CI joue la recette entière. Les suites DB-3 n’ont pas été jouées en local.

## Contraintes dures (22.12)

- **Saisie (étape 6, sans migration).** La section « Contraintes dures » déclare une couche, « Au plus » ou « Au moins », et un seuil en %. Rien n’est proposé. Une contrainte d’une autre nature se relit sans changement et peut seulement être retirée.
- **Règle.** `seuil-emprise-couche-sur-variante/1` (`apps/api/src/lib/geodata/contrainte-variante.ts`) tranche quand l’écart entre la mesure et le seuil dépasse la précision ; sinon « Non évaluée ». Au bord de l’échelle, la distance tranche : à plus de l’écart de position de la couche, la part est exactement 0 % ; contenue à plus de cet écart du bord, elle est exactement 100 % ; au contact ou plus près, « Non évaluée ». La valeur scellée reste celle de la mesure.
- **Admission à part.** Le contrôle est admis depuis le 22.12 ([décision](ADMISSION.md)), séparément de la mesure. Sans lui dans `METHODES_ADMISES`, l’écran l’annonce, l’ajout est désactivé et le serveur rend « Méthode indisponible ».
- **Mesures.** Un critère et une contrainte sur la même couche partagent la même mesure, lancée une fois par variante.

## Aperçu géométrique (22.12)

- **Lecture.** `GET /studio05/api/studies/:id/versions/:revision/apercu-variantes` relit la révision et sa comparaison avec les droits du compte, puis revérifie chaque couche (`apps/api/src/lib/studio05-apercu-variantes.ts`). Une comparaison occultée, absente ou illisible rend « indisponible », sans motif. Aucune écriture, aucune migration.
- **Aucune coordonnée.** PostGIS rend des mètres par rapport au centre du cadre ; la réponse suit un schéma strict (`packages/domain-model/src/studio05-apercu-variantes.ts`) sans origine, projection ni emprise. Une erreur SQL, qui pourrait citer un point, est remplacée par un message neutre.
- **Cadre.** La zone d’étude entière, le même pour toutes les variantes ; resserré sur l’ensemble des variantes si la plus petite y occupe moins de 24 unités sur 400. Nord en haut, échelle exacte au centre.
- **Plafonds.** Par couche : 5 000 objets et 200 000 sommets lus, 5 000 sommets dessinés, trois couches au plus. Au-delà, la couche n’est pas dessinée du tout et la légende le dit.
- **Portée.** L’aperçu illustre la comparaison : il ne sert à aucun calcul, n’est ni enregistré, ni publié, ni exporté. Une description textuelle donne les dimensions et la place de chaque variante.
- **Limite.** GeoData ne garde que la géométrie de la révision courante d’une zone : une variante révisée depuis n’est plus dessinée, et l’écran le dit.

## Reprise après visa (22.12, étape 7b)

- **Base commune lisible.** « Détails de la base commune » nomme la zone d’étude, la méthode, le système de surface, la couche, sa source et sa licence. Une donnée absente est « Non déclaré » ; un nom que le compte ne peut plus lire est « Nom indisponible ». Les identifiants et les empreintes restent dans l’export de l’étude.
- **Sans contrainte saisie**, la carte écrit « Contraintes dures : aucune saisie ». « Admissibilité : Non évaluée » ne reste que pour une contrainte saisie et non tranchée.
- **Dessin et mesure.** Un essai PostGIS recalcule la part couverte sur les seules géométries envoyées au dessin et la compare à la mesure, dans l’écart du pas de dessin. La recette relit la même part sur les tracés affichés.

## Contours conservés (22.12, lot A, migration 0133)

- **Copie.** Enregistrer une comparaison copie, dans la même transaction, le contour de chaque variante encore à la révision citée. L’aperçu redessine ainsi une variante renommée ou redessinée depuis. Une copie ne se modifie pas. La même zone citée à deux révisions a deux dessins, chacun avec son tracé.
- **Effacement.** Les copies partent avec l’étude, avec la zone, et dès l’archivage de la zone. Une zone dont l’archivage est en cours n’est pas copiée.
- **Droits.** Seul l’aperçu, réservé à l’auteur de l’étude, lit les copies ; il rend des mètres relatifs au cadre. Rien n’en sort dans l’étude, son export ou une publication.
- **Limites.** Les comparaisons déjà enregistrées ne sont pas reprises. Une zone d’étude révisée rend toujours indisponible tout le contexte de l’étude, comparaison comprise : son contour n’est donc pas copié. Aucune mesure ne se refait sur une ancienne révision.

## Variantes dessinées, révisions remesurées (25.12, migration 0190)

- **Dessin.** « Dessiner une variante » (`DessinerVariante.tsx`, `repere-site.ts`) pose les points au doigt, à la souris ou au clavier, en mètres vers l’est et le nord depuis le centre de la zone d’étude. Un contour croisé, sans surface ou hors de la zone est refusé avant l’envoi. La variante devient une zone GeoData du compte, indicative ; aucune coordonnée n’est affichée.
- **Contour repris.** `GET /studio05/api/scenarios/sources/:producteur/:id/contours` rend les contours fermés d’une Planche, placés d’après son Emplacement et le statut de son nord. Sans position, ou sans statut du nord, le repère est « non évalué » avec son motif et rien n’est placé. Un dessin de Dessin et modélisation ne déclare aucune position : toujours « non évalué ».
- **Révision passée.** La révision 2 des deux méthodes (`studio05-variante-conservee.ts`) fait le même calcul ; elle lit le contour de la zone si elle est encore à la révision demandée, sinon la copie gardée avec l’étude (0133). Sans copie, rien n’est mesuré. Chaque résultat écrit la révision du contour et dit s’il vient de la copie. L’écran ne la propose que si elle est admise.
- **Rien n’est réécrit.** Une nouvelle mesure est un nouveau résultat, dans une nouvelle révision de l’étude. Les définitions, les résultats et les études de la révision 1 ne changent pas.
- **Limite.** Une comparaison enregistrée avant la migration 0133 n’a pas de copie : sa révision passée reste « non évaluée ». Une zone d’étude révisée rend toujours le contexte indisponible.
- **Contrôles.** Recette `studio05-variantes-dessinees.mjs` sur le vrai serveur, français et anglais, 1280 et 390 px. Les suites DB-3 se jouent en CI.
