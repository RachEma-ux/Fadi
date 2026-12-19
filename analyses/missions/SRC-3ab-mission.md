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

## Visa du 7 décembre 2026 à 12 h 41 Zurich

Le [visa Design Source](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480893255) et la [décision D-GD-60](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7480903236) précisent ces conditions.

1. D-GD-60 place le Bloc hors du découpage administratif. L’identité unique associe une source qualifiée à son code Bloc. `geodata_blocs` porte cette identité et `geodata_blocs_revisions` les révisions immuables. La révision porte le nom et le type attestés, le quartier parent explicite et sa révision qualifiée, la provenance, la précision, le statut et la version GeoData publiée de l’objet géométrique. La version publiée préserve la géométrie de référence. Un retrait change son statut. Un parent absent ou non qualifié empêche le chargement du Bloc avec un motif. Les chevauchements sont conservés, les appartenances multiples exigent des liens attestés et les agrégats dédupliquent par identité et révision. Une incompatibilité ou une ambiguïté rend le résultat non évalué. Une surface exige un repère projeté qualifié. La livraison structurelle ne contient aucune donnée réelle. La décision rejoint `ADR-GEODATA-02.md` après D-GD-59 dans le premier commit de code.
2. La veille a réservé [0052 et 0053](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7481611748). La branche ajoute les tables SQL seules à `TABLES_SQL_SEULEMENT` et au contrôle `schema-ecart.test.ts`.
3. Le backlog emploie l’heure de Zurich. Les tâches de clôture incluent la comparaison des chemins modifiés au périmètre gelé par `docs/workstreams/geodata/source-v4/AUDIT.md`.
4. Le [visa É4](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483437661) du 7 décembre porte sur les six captures françaises de [la maquette](design-source/maquettes/SRC-3ab/LISEZ-MOI.md), sur ordinateur et à 390 px. Le raccord attend PR-S3 et le créneau partagé. Dans Source, l’utilisateur choisit le fond neutre avant tout cadrage du site privé.
5. Le raccord éventuel dans `PageGeoData.tsx` et la traduction `en.json` partagent un seul créneau demandé à la veille après PR-S3. Les nouvelles lectures du navigateur passent par `client.ts` et sont inscrites à l’indépendance. Le lot reprend les commandes actuelles.

Le modèle pur, ses tests, la migration et la lecture API sont autorisés par D-GD-60. La lecture respecte GEO 08. Le modèle peut qualifier un quartier connu mais retiré de `quartier_parent_non_qualifie`. Le GET le masque comme tout parent inaccessible avec `quartier_parent_absent`, une référence nulle et une liste vide. Voir [D-GD-60](../../docs/continuity/decisions/ADR-GEODATA-02.md) pour les cas de lecture.
