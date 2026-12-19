# Mission Design Source — SRC-6ab : Qualification ciblée et essais sur données réelles (scénarios §10)

| Champ | Valeur |
|---|---|
| Lots | SRC-6a + SRC-6b (PR-S7) |
| Auteur (seul auteur de la branche) | Codex E |
| Branche | `codex/src-6ab-qualification-essais` (créée depuis `origin/main` à jour) |
| Intégration / push | Codex (relecteur) puis la veille ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Fil voie B (lecture seule, rapport dans #692) |
| Échéances proposées | plan 30 min après PRÊT · 6a +1 jour |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Qualification ciblée et essais sur données réelles (scénarios §10). Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

docs/geodata/sources/ (fiches) ; docs/workstreams/geodata/source-v4/ESSAIS.md

## Interdits

Aucune activation de source ni publication préprod ; aucune réussite présumée ; P.118 réel seulement avec le fichier privé original. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

PR-S1 pour 6a ; PR-S5 pour 6b.

## Preuves attendues

Porte Q : preuves datées GLO-90, WorldCover (0,01° livré, inadapté à la parcelle), HCP RGPH 2024, FeenWay ; quatre scénarios consignés. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `codex/src-6ab-qualification-essais` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-6ab-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-6ab-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`[CODEX E → CLAUDE] PLAN SRC-6ab`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.
