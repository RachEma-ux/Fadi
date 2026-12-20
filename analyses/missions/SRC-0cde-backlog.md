# Backlog PR-S1 · SRC-0cde

Branche `codex/src-0cde-donnees-regroupement`. Périmètre de la [mission](SRC-0cde-mission.md) et du [plan visé](SRC-0cde-plan-execution.md). Les heures sont en UTC. Chaque commit suivant actualise les tâches concernées et leurs preuves.

| Id | Tâche | État | Preuve | Date et heure UTC |
| --- | --- | --- | --- | --- |
| S1-01 | Verser la fiche de mission et le plan d’exécution | fait | `04c73bf50`, fiche de #769 au SHA `9e9228d5` | 2026-12-07 06:58 |
| S1-02 | Obtenir le visa sur le plan et la réservation de migration | fait | [Visa du plan et de 0043](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7473832285) | 2026-12-07 06:27 |
| S1-03 | Relever le statut de la maquette et le périmètre de ce lot | fait | Maquette V4.2 visée dans la fiche, PR-S1 limitée aux données et à l’API | 2026-12-07 06:58 |
| SRC-0c.1 | Livrer les natures, la matrice et les référentiels avec leur provenance | fait | `72c26c33e`, trois JSON et relevé `docs/geodata/REGROUPEMENTS.md` | 2026-12-07 06:58 |
| SRC-0c.2 | Contrôler les identifiants, rangs, liens, statuts et recouvrements | fait | `node scripts/geodata/verifier-regroupements.mjs` sur les fichiers visés | 2026-12-07 07:11 |
| SRC-0d.1 | Ajouter le schéma des regroupements et sa déclaration de tables SQL | fait | `812b8303b`, migration 0043 et garde de schéma | 2026-12-07 06:58 |
| SRC-0d.2 | Raccorder à SU-1 l’import transactionnel, idempotent et archivé | fait | `812b8303b`, chargeur et tests unitaires `registre-regroupements.test.ts` | 2026-12-07 06:58 |
| SRC-0e.1 | Implémenter et tester le modèle pur de sélection croisée | fait | `c37bb6866`, six tests dans `selection-croisee.test.ts` | 2026-12-07 07:11 |
| SRC-0e.2 | Servir quatre lectures cohérentes et exposer la provenance et les motifs | fait | `c37bb6866`, contrat dans `docs/geodata/REGROUPEMENTS.md` | 2026-12-07 07:11 |
| SRC-0e.3 | Écrire les tests API du chargement et de la sélection | fait | `c37bb6866`, suite `geodata-regroupements.test.ts` inscrite au garde DB-3 | 2026-12-07 07:11 |
| SRC-0e.4 | Mesurer la sélection sur le corpus visé | fait | 3 000 appels sur 109 références, moyenne 0,044 ms et p95 0,087 ms pour le modèle pur | 2026-12-07 07:04 |
| S1-04 | Rebaser sur main et vérifier le diff et l’intégration locale | fait | `c37bb6866` sur `84d1ca872`, rebase et simulation sans conflit, contrôle de continuité vert | 2026-12-07 07:11 |
| S1-05 | Exécuter le cycle local de build, typecheck et tests | fait | [Bilan local](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474701735), builds et typecheck verts, 8 924 tests exécutés verts, 40 suites DB-3 refusées au démarrage | 2026-12-07 07:11 |
| S1-06 | Jouer la migration, le schéma et les tests d’intégration sur DB-3 attestée | en cours | [CI de la tête précédente](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7477123520), 5/5 sur les regroupements et 1 714 tests API. Nouvelle validation attendue sur la tête du report. | 2026-12-07 11:29 |
| S1-07 | Mesurer la route de sélection avec SQL et HTTP | bloqué | `Server-Timing` disponible. Attente des mesures sur cible attestée | 2026-12-07 07:11 |
| S1-08 | Tenir le backlog à jour | fait | Ce fichier, selon [la consigne de suivi](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7474830459) | 2026-12-07 07:22 |
| S1-09 | Obtenir le visa du backlog du lot | à faire | Visa du fil Design Source attendu via #692 | 2026-12-07 07:22 |
| S1-10 | Obtenir le FEU VERT de la revue croisée | en cours | [Feu vert de Codex A sur la tête précédente](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475779335), revalidation de la nouvelle tête attendue. | 2026-12-07 11:29 |
| S1-11 | Remettre la branche à la veille pour ouverture de PR | fait | [PR #772 ouverte](https://github.com/RachEma-ux/Fadi/pull/772), [réception dans #692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475943908). | 2026-12-07 08:13 |
| S1-12 | Consigner la fusion et le contrôle en préproduction | à faire | Traces à relever auprès de Claude et de la veille après intégration | 2026-12-07 07:22 |
| S1-13 | Verser la mémoire datée de clôture | à faire | À compléter avec les preuves de revue, de CI, de fusion et de préproduction | 2026-12-07 07:22 |
| S1-R1 | Distinguer le retrait de matrice de sa conservation historique | fait | `geodata-regroupements.test.ts` (retrait, remplacement, restauration) et garde de lecture `registre-regroupements.test.ts` | 2026-12-07 07:42 |
| S1-R2 | Porter le statut, la règle et l’état des liens métier dans la sélection | fait | Tests de sélection et de projection sur deux rattachements au même domaine dans `geodata-regroupements.test.ts` et `registre-regroupements.test.ts` | 2026-12-07 07:44 |
| S1-R3 | Compter les fournisseurs uniquement avec une identité qualifiée | fait | Tests `selection-croisee.test.ts` et `geodata-regroupements.test.ts` sur les libellés inversés, le filtre et une sélection vide | 2026-12-07 07:46 |
| S1-R4 | Rejouer le cycle local après les trois corrections | fait | Builds monorepo/API, typecheck et frontières verts, 8 927 tests exécutés verts, 40 suites DB-3 non jouées (`TARGET_REQUIRED`) | 2026-12-07 07:56 |
| S1-R5 | Reporter une seule fois `main@673ea663`, avec #774, et rejouer les contrôles | fait | [Signal de report](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480203782). Report sans conflit, 8 933 tests exécutés verts, 40 suites DB-3 non jouées et recette GeoData locale 343/343, dont P3-4 au zoom final. | 2026-12-07 11:30 |
