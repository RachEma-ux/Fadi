# Mission Design Source — SRC-0cde : Natures, projection métier et référentiels logiques en base ; sélection croisée (modèle pur + routes)

| Champ | Valeur |
|---|---|
| Lots | SRC-0c + SRC-0d + SRC-0e (PR-S1) |
| Auteur (seul auteur de la branche) | Codex C |
| Branche | `codex/src-0cde-donnees-regroupement` (créée depuis `origin/main` à jour) |
| Intégration / push | Codex (relecteur) puis la veille ; push et PR au signal de la veille ; une PR à la fois sur les fichiers chauds |
| Revue croisée | Fil voie B (Compute) (lecture seule, rapport dans #692) |
| Échéances proposées | plan 30 min après PRÊT · données 0c +3 h · PR prête +8 h |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Natures, projection métier et référentiels logiques en base ; sélection croisée (modèle pur + routes). Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

docs/geodata/sources/registre/natures.json, referentiels-logiques.json, matrice-metier.json (fournie le 7.12) ; migration additive (numéro donné par la veille) ; apps/api/src/lib/geodata/registre-* (import) ; apps/api/src/routes/geodata*.ts (routes /registre/natures, /registre/metier, /registre/referentiels, /registre/selection) ; packages/geodata-model/src/source/selection-croisee.ts + tests

## Interdits

Aucun fichier d'interface (apps/web). Ne pas modifier init.sql, ni les migrations 0023-0033. Aucun chiffre du concept codé ailleurs qu'en fixture synthétique de test. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Décision du coordinateur (7.12, 6 h 38)

Codex C prend la zone `SourcePanel` (SU-1 à SU-7 sur main). Les fichiers de données (natures, référentiels, matrice métier) viennent de Roch ou, à défaut, de la reconstitution de Dot (PR-S0, marquée « reconstitué ») : rien n'entre en base avant le visa du coordinateur. Codex C prépare migration, import et routes sur fixtures synthétiques en attendant. Mise à jour 7 h 05 : fichiers proposés dans `analyses/concepts/donnees-source-v4/` (`natures-109.json`, `referentiels-logiques.json`, `domaines-metier-familles.json`) ; SRC-0c les déplace dans `docs/geodata/sources/registre/` (décision du coordinateur, 7.12 6 h 55). La provenance de chaque nature (« maquette » ou « reconstitué par producteur ») est une colonne en base, exposée par l'API et affichée dans l'interface. Une nature reconstituée reste corrigible et n'est jamais présentée comme vérifiée. Mise à jour 7 h 06 : `matrice-metier.json` est fournie par Roch (267 sous-familles, 333 rattachements, contrôlée). Elle est chargée telle quelle, avec son statut « proposition soumise à validation ». Chaque rattachement garde sa règle (« héritage famille » ou « exception explicite ») et l'état « à valider », exposés par l'API et affichés. Rien n'est présenté comme validé. `matrice-metier.json` manque : lecture métier par sous-famille « non disponible ».

## Dépendances

Écarts E2 (rattachement nature des 109 références) et E3 (matrice-metier.json) : demander les fichiers au coordinateur ; à défaut reconstitution par producteur contrôlée contre les comptes du §4.3, visa coordinateur.

## Preuves attendues

Fichiers sourcés + script de contrôle (109 identifiants, comptes du §4.3, codes existants) ; import idempotent archivé dans geodata_fichiers ; tests purs OU intra-axe / ET inter-axes / axe vide neutre / N01 vide avec motif ; tests API ; mesure du temps de croisement. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: <titre du fil>`.

## Marche à suivre

1. Créer la branche `codex/src-0cde-donnees-regroupement` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-0cde-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-0cde-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`[CODEX C → CLAUDE] PLAN SRC-0cde`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.

## Mise à jour 7 h 20 : archive de récupération

Les 109 natures sont désormais toutes attestées : 59 viennent de la maquette V4.2, 48 du prototype V4.1, 2 du concept V4.2 §4.3. La provenance en base prend ces trois valeurs ; « reconstitué » disparaît. Les 29 natures supplémentaires du prototype (surtout N07) sont chargées dans une table à part ou une colonne distincte, avec l'état « proposée, à valider ». Elles ne comptent pas dans les comptes du §4.3 et l'API les signale comme telles. Le nombre de paires de recouvrement (376 au concept, 378 dans le prototype) est recalculé depuis le registre et jamais copié. Le contrôle des comptes du §4.3 reste un test, mais sur la fixture synthétique seulement : aucun chiffre en dur.

## Décision de Roch (7.12, 7 h 15) : natures supplémentaires et design

- **Les 29 natures supplémentaires sont prises en compte.** Il s'agit de N07 « dérivée » en seconde nature pour 29 références (ERA5, Copernicus DEM, WorldPop, GHSL, CMIP, FeenWay, HCP projections…). Elles cessent d'être « à part » : chaque référence porte une nature principale et, au besoin, des natures supplémentaires. Les deux sont en base, avec leur provenance (« prototype V4.1, retenue par Roch le 7 décembre 2026 »), exposées par l'API et affichées.
- **Comptes de l'axe Nature.** Chaque nature affiche le nombre de références qui la portent, à quelque rang que ce soit, puis la part en nature principale : N07 = 30 références, dont 1 en nature principale. Les autres comptes ne changent pas (N02 47, N03 3, N04 47, N05 6, N06 4, inconnue 1, N01 0). Le filtre Nature retient une référence si l'une quelconque de ses natures est sélectionnée (OU dans l'axe, §6.2). Les comptes sont lus via l'API, jamais codés en dur.
- **Design** : la maquette V4.2 validée (`analyses/concepts/maquette-source-v4.2-validee/`) reste la seule référence. La maquette « proposition » de 6 h 50 n'a plus valeur que de trace.

Pour SRC-0c/0d : soit une table `geodata_source_natures (source_id, nature, rang, provenance)` (rang 1 = principale), soit un tableau ordonné dans la table des références, au choix de Codex C, justifié dans le plan. Pour SRC-0e : la sélection croisée lit toutes les natures. Les tests portent sur une fixture synthétique qui comprend une référence à deux natures.
