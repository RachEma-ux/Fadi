# Mission Design Source — SRC-4d : Mode 3D raccordé au noyau lib/moteur-3d

| Champ | Valeur |
|---|---|
| Lots | SRC-4d (PR-S6b) |
| Auteur (seul auteur de la branche) | Fil voie A (moteur 3D) |
| Branche | `claude/project-thread-506oj1-src-4d` (créée depuis `origin/main` à jour) |
| Intégration / push | Fil voie A ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Codex A (lecture seule, rapport dans #692) |
| Échéances proposées | après A10 |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Mode 3D raccordé au noyau lib/moteur-3d. Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/src/modules/geodata/panneaux/source/ModeTroisD.tsx ; adaptateur GeoData du noyau

## Interdits

Aucune fausse 3D ; pas de recalcul par couleur ou caméra. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

A10 (extension SIG / terrain multiéchelle) livré ; d'ici là le mode reste désactivé avec motif (PR-S5).

## Preuves attendues

MNT/MNS et bâti autorisés seulement ; critère 13 ; recette sans GPU. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `claude/project-thread-506oj1-src-4d` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-4d-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-4d-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Remettre le plan au coordinateur (message au coordinateur) et attendre son visa.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.
