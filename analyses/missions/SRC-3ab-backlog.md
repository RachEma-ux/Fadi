# Backlog PR-S4 · SRC-3ab

Branche `codex/src-3ab-territoire-bloc`. Voir la [fiche](SRC-3ab-mission.md) et le [plan d’exécution](SRC-3ab-plan-execution.md). Les heures sont en heure de Zurich. Chaque commit suivant actualise les tâches concernées et leurs preuves.

| Id | Tâche | État | Preuve | Date et heure Zurich |
| --- | --- | --- | --- | --- |
| S4-01 | Verser la fiche de mission, le plan et le backlog | fait | Premier commit documentaire sur `origin/main@84d1ca872`, fiche de #769 au SHA `9e9228d5` | 2026-12-07 08:32 |
| S4-02 | Relever les contrats du territoire, du site privé et de la carte | fait | Audit de `PageGeoData`, `BarreTerritoriale`, `site-prive-ops` et de la recette SU-7 dans le plan | 2026-12-07 08:32 |
| S4-03 | Soumettre les documents et la proposition de décision D | fait | [Plan et proposition dans #692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475121845), branche documentaire publiée à `684c939a` | 2026-12-07 09:13 |
| S4-04 | Obtenir le visa de la fiche | fait | [Visa de la fiche sous É1–É5](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480893255), écarts reportés dans la fiche | 2026-12-07 12:47 |
| S4-05 | Obtenir le visa de la maquette FR sur ordinateur et à 390 px | fait | Six captures et notice sur `bad2ca32`, [visa É4](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483437661) accordé | 2026-12-07 14:25 |
| SRC-3b.1 | Faire décider l’identité, le quartier parent, les révisions et la règle de chevauchement | fait | [D-GD-60 accordée](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480903236), inscription à l’ADR lors du premier commit de code | 2026-12-07 12:41 |
| SRC-3b.2 | Réserver et écrire la migration additive et les gardes | en validation | `0052` index concurrent et `0053` tables et gardes. [Numéros réservés](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7481611748). Contrôle statique exécuté | 2026-12-07 13:19 |
| SRC-3b.3 | Écrire le modèle pur et ses tests d’agrégation | fait | Le modèle vérifie la référence, la qualification et l’attestation du quartier parent. D-GD-60 inscrite à l’ADR | 2026-12-07 13:19 |
| SRC-3b.4 | Livrer la lecture autorisée et sa suite DB-3 | en validation | Lecture `/source/blocs` et huit témoins SQL et HTTP écrits. Exécution sur la seule cible attestée DB-3 | 2026-12-07 13:20 |
| SRC-3a.1 | Raccorder Source à la sélection territoriale et aux révisions existantes | bloqué | PR-S3 fusionnée et intégration au point de composition approuvé | 2026-12-07 08:32 |
| SRC-3a.2 | Afficher les modes disponibles, le contexte du site et « Blocs non définis » | bloqué | PR-S3, lecture Bloc et maquette de l’intégration Source | 2026-12-07 08:32 |
| SRC-3a.3 | Appliquer et vérifier la confidentialité dans Source | bloqué | Repli visé. Vérifier SU-3/SU-7 après le raccord à Source | 2026-12-07 08:32 |
| S4-06 | Vérifier le panoramique, le zoom et le choix explicite de contexte | à faire | Recette Source et preuves de non-acquisition et de non-écriture | 2026-12-07 08:32 |
| S4-07 | Rejouer la recette privée synthétique et consigner les captures FR/EN | à faire | SU-7 et scénario Source sur ordinateur et téléphone. P.118 réel attend le fichier autorisé | 2026-12-07 08:32 |
| S4-08 | Rebaser et exécuter les contrôles locaux puis les essais sur DB-3 attestée | à faire | Cycle et contrôles décrits dans le plan, preuves de CI à conserver | 2026-12-07 08:32 |
| S4-09 | Obtenir le FEU VERT de la revue croisée | à faire | Fil cas 4, rapport dans #692 | 2026-12-07 08:32 |
| S4-10 | Remettre la branche à la veille après accord | à faire | Avis de préparation, SHA final, tests et accord via #692 | 2026-12-07 08:32 |
| S4-11 | Consigner la fusion | à faire | Trace de la veille après intégration | 2026-12-07 12:47 |
| S4-12 | Déposer la mémoire datée de clôture | à faire | Preuves des visas, des tests, de la revue et de la préproduction | 2026-12-07 08:32 |
| S4-13 | Obtenir le visa du plan | fait | [Visa du plan sous É1–É5](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480893255), écarts reportés dans le plan | 2026-12-07 12:47 |
| S4-14 | Obtenir le visa du backlog | fait | [Visa du backlog sous É1–É5](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480893255), tâches et horaires actualisés | 2026-12-07 12:47 |
| S4-15 | Comparer le diff au périmètre gelé de SRC-0a | bloqué | `docs/workstreams/geodata/source-v4/AUDIT.md` est attendu, absent de la base `59e7897d` | 2026-12-07 12:47 |
| S4-16 | Consigner le contrôle en préproduction | à faire | Trace datée du contrôle de la veille après fusion | 2026-12-07 12:47 |
| S4-17 | Réserver le créneau de raccord des fichiers partagés | bloqué | PR-S3 fusionnée et créneau unique pour `PageGeoData.tsx` et `en.json` | 2026-12-07 12:47 |
| S4-18 | Vérifier la reprise de 0052 après un verrou indisponible | bloqué | P1 de la [revue de B](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483416856). Le lanceur relève de [#804](https://github.com/RachEma-ux/Fadi/pull/804). Vérifier la validité de l’index avant journalisation et l’application de 0053 après reprise | 2026-12-19 16:28 |
| S4-19 | Documenter le retrait du quartier parent | en validation | P2 documenté dans D-GD-60, la fiche et le plan. Contre-revue et témoins SQL/HTTP sur DB-3 attendus | 2026-12-19 16:28 |
