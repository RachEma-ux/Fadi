# Mission Design Source — SRC-1abc : Quatre blocs et trois axes dans le panneau Source (écrans 1, 2, 5)

| Champ | Valeur |
|---|---|
| Lots | SRC-1a + SRC-1b + SRC-1c (PR-S2) |
| Auteur (seul auteur de la branche) | Dot |
| Branche | `claude/project-thread-38ykf3-src-1abc` (créée depuis `origin/main` à jour) |
| Intégration / push | Fil intégrateur (patchs de Dot) ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Codex A (lecture seule, rapport dans #692) |
| Échéances proposées | plan à la porte M · patch PR-S0 + 1 jour |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Quatre blocs et trois axes dans le panneau Source (écrans 1, 2, 5). Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/src/modules/geodata/panneaux/SourcePanel.tsx ; nouveau dossier panneaux/source/ ; client.ts ; geodata.css (règles du panneau Source) ; apps/web/src/lib/i18n/en.json

## Interdits

Aucun autre onglet ni la carte de Source ; PageGeoData.tsx seulement si l'audit SRC-0a l'exige (fichier chaud, accord de la veille) ; aucun libellé anglais dans le code ; aucun symbole Unicode. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

PR-S0 (porte M) et PR-S1 fusionnées ou routes disponibles sur la branche.

## Preuves attendues

Ordre exact des quatre blocs ; trois vues parallèles résorbées sans perte ; listes Familles (native, métier si chargée, référentiels), Nature, Fournisseurs ; téléphone 390 px sans défilement horizontal ; contrastes 4,5:1 ; captures FR/EN comparées à la maquette ; recettes geodata*.mjs vertes (porte N). Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `claude/project-thread-38ykf3-src-1abc` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-1abc-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-1abc-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`Dot · PLAN SRC-1abc`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.

## Mise à jour 7 h 20 : référence d'acceptation

La maquette V4.2 validée (concept §6.8, §14) fait foi pour les écrans 1, 2, 5, 6, 7 et 8 : captures dans `analyses/concepts/maquette-source-v4.2-validee/` et dans `docs/workstreams/geodata/source-v4/maquette/` après PR-S0. Les captures FR de la recette sont comparées à ces écrans. Les valeurs viennent de l'API, jamais de la maquette. Les symboles « × », « › » et « ? » deviennent des icônes SVG. Nature et niveau de preuve s'affichent séparément (critères 27 à 29).
