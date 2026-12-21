# Mission Design Source — SRC-7 : Recette de l'onglet Source et non-régression

| Champ | Valeur |
|---|---|
| Lots | SRC-7 (PR-S8) |
| Auteur (seul auteur de la branche) | Fil intégrateur (patchs de Dot) |
| Branche | `claude/project-thread-38ykf3-src-7` (créée depuis `origin/main` à jour) |
| Intégration / push | Fil intégrateur ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Codex E puis C en lecture seule dans #847 |
| Échéances proposées | après PR-S7 |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Recette de l'onglet Source et non-régression. Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/e2e/geodata-source.mjs ; .github/workflows/ci.yml + E2E_DEFAUT ; docs/workstreams/geodata/source-v4/RECETTE.md

## Interdits

ci.yml : une seule branche à la fois (veille). Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

Tous les autres lots fusionnés (sauf SRC-4d).

## Preuves attendues

Tableau des 29 critères avec preuve ; recettes geodata*.mjs inchangées vertes ; FR/EN, téléphone, clavier. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `claude/project-thread-38ykf3-src-7` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-7-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-7-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Remettre le plan au coordinateur (message au coordinateur) et attendre son visa.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.

## Visa de démarrage, 20 décembre 2026

Le plan a été visé dans #825. La base de la branche est `main@cc22d74c007633980b75650f89bc0805ed58c3b4`. Le visa initial désignait A et C. E remplace A, et l’issue #847 porte la coordination de la remise et du renvoi SRC-7-R. Le coordinateur a confirmé les fichiers de continuité GeoData, la tranche `complements` et l’inscription unique dans `E2E_DEFAUT`. L’intégration confirme le créneau de CI avant le push et pose le trailer de son fil. La remise est prévue à 23 h 30 Zurich. Les capacités SRC-4c sont relevées sur la tête effectivement intégrée. Chaque défaut applicatif découvert est documenté pour arbitrage. [Visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893698795) · [Renvoi SRC-7-R](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895763577)
