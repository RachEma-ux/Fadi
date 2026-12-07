# Mission Design Source — SRC-0ab : Audit de l'onglet Source actuel et maquette des huit écrans (§6.8)

| Champ | Valeur |
|---|---|
| Lots | SRC-0a + SRC-0b (PR-S0) |
| Auteur (seul auteur de la branche) | Dot |
| Branche | `claude/project-thread-38ykf3-src-0ab` (créée depuis `origin/main` à jour) |
| Intégration / push | Fil intégrateur (patchs de Dot) ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Codex C (lecture seule, rapport dans #692) |
| Échéances proposées | plan 8 h 30 · audit 10 h · maquettes 11 h 30 (heure suisse, 7.12) |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Audit de l'onglet Source actuel et maquette des huit écrans (§6.8). Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

docs/workstreams/geodata/source-v4/AUDIT.md ; docs/workstreams/geodata/source-v4/maquette/ (PNG + maquettes.mjs)

## Interdits

Aucun fichier de code. Lecture seule de apps/web/src/modules/geodata/ et apps/api/src/routes/geodata*. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Décision du coordinateur (7.12, 6 h 38)

PR-S0 passe avant V02 et C5. Si Roch n'a pas fourni à 8 h la maquette des 8 écrans, la liste des natures des 109 références et `matrice-metier.json`, Dot les reconstitue dans cette PR : maquette d'après §6.3–§6.8, `docs/geodata/sources/registre/natures.json` et `referentiels-logiques.json` d'après §4.2–§4.3 ; chaque fichier et chaque valeur marqués « reconstitué » ; contrôle contre les comptes du §4.3 (N02 47, N03 3, N04 47, N05 6, N06 4, N07 1, inconnue 1, N01 0) ; visa du coordinateur avant tout chargement en base.

## Maquette fournie par Roch (7.12, 6 h 50)

La maquette « GeoData — Onglet Source (proposition) » est versée dans `analyses/concepts/maquette-source-proposition/` (captures + LISEZ-MOI ; HTML dans le dossier du projet et le Drive). **Elle remplace la reconstitution de la maquette** : SRC-0b reprend tels quels les écrans 2, 3, 4, 6 et 7 ; il **refait** les écrans 1 et 5 selon la configuration validée des quatre blocs (§6.2, §6.8 : carte ≈ 54 %, panneau ≈ 46 %, blocs numérotés, bloc Présentation 3 × 2) et adapte l'écran 8 aux sept natures N01–N07 ; boutons « Retenir », bloc Données retenues et bloc Présentation ajoutés d'après §6.4–§6.6 ; « › » remplacé par une icône SVG. Mise à jour 7 h 05 : les natures des 109 références et les 15 référentiels sont fournis dans `analyses/concepts/donnees-source-v4/` (59 natures relevées dans la maquette, 50 reconstituées, comptes du §4.3 contrôlés) : **Dot n'a plus à les reconstituer**. `matrice-metier.json` manque toujours : ne pas l'inventer.

## Dépendances

—

## Preuves attendues

Audit (inventaire, périmètre gelé, destination du contenu des trois vues actuelles, capacités réelles par mode) ; huit écrans PNG ordinateur 1440 px et téléphone 390 px ; icônes SVG à la place de « × » et « ? » ; valeurs lues au registre de main. Porte M par le coordinateur. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `claude/project-thread-38ykf3-src-0ab` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-0ab-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-0ab-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`Dot · PLAN SRC-0ab`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.

## Mise à jour 7 h 20 : maquette V4.2 validée retrouvée

La maquette validée des huit écrans (concept §15) est versée en captures dans `analyses/concepts/maquette-source-v4.2-validee/`. **SRC-0b ne refait plus aucun écran.** Il dépose dans `docs/workstreams/geodata/source-v4/maquette/` les huit captures de la maquette validée, telles quelles, avec un relevé écran par écran : sections du concept couvertes, composants SourcePanel touchés, icônes SVG à substituer à « × », « › » et « ? », libellés à passer dans en.json. Il ajoute une variante anglaise des écrans 1 et 5 seulement si l'audit SRC-0a l'exige. La porte M est franchie par la maquette validée elle-même. Le coordinateur contrôle seulement la conformité du relevé. Échéance de SRC-0b ramenée à 10 h 30. Les natures ne sont plus reconstituées, ni par Dot ni par personne : voir `analyses/concepts/donnees-source-v4/LISEZ-MOI.md`.
