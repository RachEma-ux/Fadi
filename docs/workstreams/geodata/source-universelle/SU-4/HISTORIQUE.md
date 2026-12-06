# SU-4 — Historique de la branche `claude/geodata-su4-disponibilite`

Heures en heure suisse (CET).

## Origine

Branche créée depuis `claude/geodata-su1-registre-en-base` (`b87a0093`, PR #706 en CI, non fusionnée). À rebaser sur
`main` après la fusion de SU-1 ; migration numérotée 0026 (0023 / 0024 : SU-1 ; 0025 : SU-3).

## Journal (5 décembre 2026)

- **18 h 20** — lecture d'AGENTS.md, CLAUDE.md, mission / plan / historique SU-1, code SU-1, programme
  (`PROGRAMME.md` de la branche `claude/project-thread-q4hyzp`), fiches livrées, registre, découpage et moteur de carte.
- **18 h 30** — fichier `registre/disponibilite-correspondances.json` (63 fiches rattachées, 141 liens, 1 fiche non
  rattachée motivée, 21 territoires déclarés lus) ; modèle pur `matrice-disponibilite.ts` ; geodata-model 41 fichiers /
  320 tests réussis.
- **18 h 35 – 18 h 45** — migration 0026, chargement et lecture (`lib/geodata/disponibilite.ts`), route
  `GET /disponibilite`, chaîne d'import ; tests API ciblés (`disponibilite.test.ts` 6 tests, `sql-interpolation-garde`,
  `migrations.test.ts`) réussis.
- **18 h 40 – 18 h 50** — recette locale sur PostgreSQL 16.15 jetable (`/tmp`, **sans PostGIS**) :
  - `geodata_fichiers` et `geodata_journal` recréés d'après `init.sql`, puis 0023, 0024 et **0026 appliquées sans erreur** ;
  - chargement des correspondances avant le registre : refusé, rien d'écrit ; registre chargé (SU-1) puis correspondances :
    141 liens / 63 fiches, territoires 3 « pays », 2 « mondial », 16 « indéterminée », 1 fiche non rattachée, fichier
    archivé rôle `registre`, journal `disponibilite.correspondances.charge` ; second chargement : `inchange` ;
  - lecture `lireDisponibilite` sur des tables minimales et des fonctions `ST_Intersects` / `ST_AsGeoJSON` **simulées**
    (boîtes en texte, pas PostGIS) : pays MA → 3 publiées / 257 déclarées / 7 candidates / 0 inconnue ; unité sans objet
    de la couche → `emprise-sans-objet` (candidat) et la cellule retombe à « déclaré » ; raster → « publié » par
    l'emprise ; unité ou pays absents → `territoire-absent`. Valide la syntaxe SQL et les jointures, pas le comportement
    PostGIS réel.
- **18 h 50** — vue « Disponibilité » (`panneaux/Disponibilite.tsx`), client, emprises sur la carte, CSS (variables du
  module), 36 traductions, recette `geodata.mjs` étendue.
- **18 h 50 – 18 h 58** — vérifications : `npm run typecheck` (tous les espaces de travail, 0 erreur) ; geodata-model
  41 fichiers / 320 tests ; web 270 fichiers / 1 965 tests réussis (2 ignorés), dont `design/plafonds` ; API
  1 271 tests réussis hors base, 34 suites refusées par la garde DB-3 comme sur la branche SU-1 (aucune nouvelle) ;
  `npm run build` réussi ; `scripts/check-module-deps.mjs` conforme. Commits `4650cd3d`, `085bd0a4`, `d99cebd3`.
- Non exécuté sur ce poste : recette `apps/web/e2e/geodata.mjs` (PostGIS absent, pas de démon Docker), requête
  `SQL_PUBLICATIONS` sur PostGIS réel, contrôle `scripts/validation/migration-montee-version.mjs` : à constater en CI.
| 2026-12-06 | 01 h 20 | Superviseur : revue Codex (P2) — premier rang du pays calculé sur les seules versions publiées et consultables ; test ajouté. |
