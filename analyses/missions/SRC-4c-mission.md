# Mission Design Source — SRC-4c : Diagramme, Série temporelle, Profil / Coupe par les représentations natives

| Champ | Valeur |
|---|---|
| Lots | SRC-4c (PR-S6) |
| Auteur (seul auteur de la branche) | Fil voie B (Compute) |
| Branche | `claude/project-thread-ri1z3y-src-4c` (créée depuis `origin/main` à jour) |
| Intégration / push | Fil voie B ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Codex B (lecture seule, rapport dans #692) |
| Échéances proposées | plan à la fusion de PR-S5 |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Diagramme, Série temporelle, Profil / Coupe par les représentations natives. Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/src/modules/geodata/panneaux/source/ (ModeDiagramme, ModeSerie, ModeProfil) ; réutilisation GraphiqueSvg, terrain-ops

## Interdits

Aucun moteur parallèle (GDE non mandaté : représentations natives seules) ; aucune interpolation. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

PR-S5 fusionnée.

## Preuves attendues

Dates et lacunes visibles, unités, dénominateur ; motifs d'indisponibilité ; captures. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `claude/project-thread-ri1z3y-src-4c` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-4c-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-4c-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Remettre le plan au coordinateur (message au coordinateur) et attendre son visa.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.
