# État ASP-L12, comparaison de scénarios

Mis à jour : 2026-12-22.

L’onglet Comparer relit la révision exacte de l’étude liée et présente la comparaison scellée avec elle : variantes, poids, repères de normalisation, preuves, contraintes dures, sensibilité et limites. Le calcul est pur (`packages/domain-model/src/studio05-comparaison.ts`). Le serveur lit et occulte les résultats selon les droits courants (`apps/api/src/lib/studio05-comparaison.ts`). Aucune migration.

Une donnée absente reste « Non évalué ». Une contrainte dure non satisfaite écarte la variante. Le classement exige une base commune établie. Le modèle classe une variante sans contrainte déclarée, mais l’écran n’affirme son admissibilité que sur une contrainte vérifiée ; sinon « Admissibilité : Non évaluée ». Les poids sont relatifs : chaque poids est divisé par le total déclaré, qui n’a pas à faire 100. Le panneau ne contient aucun éditeur : les critères et les poids n’ont pas encore de saisie dans l’interface.

## Affichage (22.12)

Les sept sections sont pliées par défaut avec `SectionPliee.tsx`. Leur résumé donne d’abord ce qui échoue ou n’est pas évalué. Les cartes des variantes restent visibles. « Consulter les preuves » déplie la section visée et y place le focus. « Révision lue » paraît quand la révision relue diffère de celle du brouillon.

## Preuves

Contrôle des types, tests unitaires du modèle, de l’API et du web, et recette Chromium `studio05-analyse-sites.mjs` en français et en anglais à 1280 et 390 px, avec un service HTTP de recette. En local, la recette a été jouée sans le contrôle du repère Globe à 360 px, dont l’écart local est connu ; la CI joue la recette entière. Les suites DB-3 n’ont pas été jouées en local.
