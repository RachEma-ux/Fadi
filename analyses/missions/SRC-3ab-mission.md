# Mission Design Source — SRC-3ab : Contexte territorial dans Source et niveau Bloc

| Champ | Valeur |
|---|---|
| Lots | SRC-3a + SRC-3b (PR-S4) |
| Auteur (seul auteur de la branche) | Codex C |
| Branche | `codex/src-3ab-territoire-bloc` (créée depuis `origin/main` à jour) |
| Intégration / push | Codex (relecteur) puis la veille ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Fil cas 4 (site de projet commun) (lecture seule, rapport dans #692) |
| Échéances proposées | proposition de schéma Bloc au coordinateur avec le plan · PR prête après PR-S3 |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Contexte territorial dans Source et niveau Bloc. Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/src/modules/geodata/panneaux/source/ContexteTerritorial.tsx ; packages/geodata-model/src/blocs.ts ; migration additive geodata_blocs (si décidée) ; décision D-GD-xx

## Interdits

BarreTerritoriale et site-prive-ops réutilisés sans changer leur comportement ailleurs ; aucun contour de bloc inventé ; rural et administratif inchangés. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

PR-S3 fusionnée pour l'interface ; la partie base (3b) peut avancer dès PR-S1. Décision de schéma Bloc par le coordinateur avant le code de 3b.

## Preuves attendues

Zoom et panoramique sans effet sur le territoire ni acquisition (test) ; gardes SU-3/SU-7 ; « Blocs non définis » ; agrégation sans double compte. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `codex/src-3ab-territoire-bloc` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-3ab-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-3ab-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`[CODEX C → CLAUDE] PLAN SRC-3ab`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.
