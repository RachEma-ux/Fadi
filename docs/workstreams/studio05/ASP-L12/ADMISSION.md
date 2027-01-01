# Admission d’une méthode de comparaison

## `emprise-couche-sur-variante`, révision 1

**Décision du coordinateur du projet, 22 décembre 2026, 8 h 24 (Zurich).** La méthode est admise pour comparer des variantes dans Studio 05.

L’admission porte sur la définition écrite de l’étape 4b (arbre `e080e58f2c6b995d36b108e2e9a41f99b82ad733`), lue par un relecteur indépendant qui la recommande. Relecture complémentaire prévue après le 26 décembre 2026.

Limites de l’admission :

- couches dont l’emprise couverte est déclarée et couvre la zone d’étude ;
- mesure d’une part d’aire, avec sa précision affichée ; l’écart dû aux côtés longs reste une « estimation non mesurée » ;
- ce n’est ni un contrôle du règlement, ni une conformité ;
- toute modification du calcul ou de la définition exige une révision 2 et une nouvelle décision.

Depuis l’étape 4b, la définition a reçu une seule phrase, dans `egalite` : la preuve que deux variantes nettement distinctes n’ont jamais le même rang (étape 5b). Elle ne change ni la règle ni le calcul. Le coordinateur du projet a confirmé le 22 décembre 2026, à 8 h 28 (Zurich), que l’admission porte sur ce texte de l’étape 5b (arbre `e971b609a92d789a73244ee1409cad372249a11e`).

Le texte admis est `definitionRatioVariante` (`apps/api/src/lib/geodata/ratio-variante.ts`). Un essai en fige l’empreinte.

## `seuil-emprise-couche-sur-variante`, révision 1

**Décision du coordinateur du projet, 22 décembre 2026, 9 h 58 (Zurich), précisée à 10 h 18.** La méthode est admise pour contrôler une contrainte dure dans Studio 05, à condition que la relecture indépendante de son dernier texte soit favorable. La condition est remplie : avis favorable, sans réserve, le 22 décembre 2026, sur le texte de l’étape 8b (arbre `f5873d977d823f675b928d38ed0e73213238b256`).

Limites de l’admission :

- « Au plus » et « Au moins » seulement ; tout autre comparateur laisse la contrainte non évaluée ;
- le seuil est saisi par la personne : aucun n’est proposé, et le résultat n’est ni une conformité ni un contrôle du règlement ;
- la mesure vient de `emprise-couche-sur-variante/1`, avec ses propres limites ;
- toute modification du calcul ou de la définition exige une révision 2 et une nouvelle décision.

Le texte admis est `definitionContrainteVariante` (`apps/api/src/lib/geodata/contrainte-variante.ts`). Un essai en fige l’empreinte.

## Révision 2 des deux méthodes

**Décision du coordinateur du projet, 25 décembre 2026, 21 h 15 (Zurich).** `emprise-couche-sur-variante/2` et `seuil-emprise-couche-sur-variante/2` sont admises dans Studio 05, sous quatre conditions :

- le calcul est prouvé identique à celui de la révision 1 ;
- l’ancien résultat est gardé, et les études scellées restent intactes ;
- chaque résultat écrit de quelle révision vient le contour, et si c’est la copie gardée ;
- la relecture indépendante est favorable : ce commit ne se pose qu’après elle.

La révision 2 ne change que la lecture du contour de la variante : celui de la zone si elle est encore à la révision demandée, sinon la copie gardée avec l’étude (0133), sinon rien. Les limites de la révision 1 valent aussi. Les couches et les droits sont ceux du jour de la mesure.

Les textes admis sont `definitionRatioVariante2` et `definitionContrainteVariante2` (`apps/api/src/lib/studio05-variante-conservee.ts`). Un essai en fige l’empreinte ; un autre prouve que les requêtes ne diffèrent que par le contour lu.
