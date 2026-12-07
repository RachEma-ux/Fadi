# Mission Design Source — SRC-4ab-5 : Données retenues, grille des six modes (Carte, Tableau), raccord acquisitions SU-5

| Champ | Valeur |
|---|---|
| Lots | SRC-4a + SRC-4b + SRC-5 (PR-S5) |
| Auteur (seul auteur de la branche) | Codex D |
| Branche | `codex/src-4ab-5-retenues-presentation` (créée depuis `origin/main` à jour) |
| Intégration / push | Codex (relecteur) puis la veille ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Dot (revue croisée) (lecture seule, rapport dans #692) |
| Échéances proposées | plan à la fusion de PR-S3 · PR +1 jour |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Données retenues, grille des six modes (Carte, Tableau), raccord acquisitions SU-5. Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/src/modules/geodata/panneaux/source/ (BlocRetenues, BlocPresentation, ModeCarte, ModeTableau) ; route /geodata/api/source/retenues seulement si l'audit constate la lacune ; raccords PlansAcquisition / lib/geodata/acquisitions

## Interdits

Aucune seconde carte ; Colorgram raccordé sans réécriture ; D-GD-32 ; aucune acquisition implicite ; mode 3D livré « désactivé avec motif ». Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

PR-S3 fusionnée.

## Preuves attendues

Lignes consultable / instruction avec l'état en toutes lettres ; Retirer 44 px ; grille 3 × 2 plein / cerclé / grisé avec motif en clair ; test « déplacer la carte ne lance rien » ; critères 8, 23, 24, 29. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `codex/src-4ab-5-retenues-presentation` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-4ab-5-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-4ab-5-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`[CODEX D → CLAUDE] PLAN SRC-4ab-5`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.
