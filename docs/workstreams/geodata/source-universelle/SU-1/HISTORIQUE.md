# SU-1 — Historique de la branche `claude/geodata-su1-registre-en-base`

Heures en heure suisse (CET).

## Origine

Le contenu repris vient de la PR [#688](https://github.com/RachEma-ux/Fadi/pull/688) (branche
`feat/687-geodata-source-registre`, dernier commit `1b5c142e`) : registre `registre-universel-v2.json` (repris octet pour
octet, SHA-256 `01ff54f1c4a958377ec9ce9959a1b0c4d7d9d44035f0248d3d4f36e96e46a624`), validateur `registre-documentaire.ts`,
porte `politique-acquisition.ts`, onglet `SourcePanel.tsx`, client, CSS, traductions, extension de `geodata.mjs`. Ces
éléments ont été réappliqués sur `main` (et non fusionnés), puis corrigés selon l'audit (voir `MISSION.md`). Non repris :
`planche-appareils-electriques.mjs`, `analytique-environnement.ts` (SU-6), `docs/workstreams/moteur-3d/*`, les sections
« Checkpoint 2026-12-05 » de STATUS / HANDOFF de #688 (remplacées par la section SU-1).

## Journal

- **5 décembre 2026, 17 h 40** — branche avancée à `origin/main@737d2de1` (+8 commits) ; lecture d'AGENTS.md, CLAUDE.md,
  HANDOFF GeoData, programme, diff de #688.
- **17 h 49** — `d6ac6940` : modèle pur (`registre/`), modalités et correspondance, porte d'acquisition sur `USAGES`,
  onglet `source` dans `ONGLETS_GEODATA` ; geodata-model : 40 fichiers, 310 tests réussis.
- **17 h 53** — `1e92179d` : registre JSON, migrations 0023 / 0024, chargement idempotent, archive rôle `registre`, routes
  SQL et diagnostic ; tests API ciblés (4 fichiers, 25 tests) réussis.
- **17 h 55 – 18 h 00** — recette locale sur PostgreSQL 16.15 jetable (`/tmp`, sans PostGIS ; `geodata_fichiers` et
  `geodata_journal` recréés d'après `init.sql`, puis 0023 et 0024 appliquées) :
  - archive puis chargement : 5 niveaux de preuve, 7 domaines, 33 familles, 267 sous-familles, 109 sources, 737 liens,
    fichier archivé rôle `registre` ; second chargement : `inchange` ;
  - registre réduit d'une source (copie en `/tmp`) : 108 sources, 731 liens actifs, 1 source retirée (non effacée) ;
    rechargement du fichier livré : source rétablie, 737 liens actifs, 2 chargements consignés ;
  - `UPDATE … SET autorisation_exploitation = true` refusé par `geodata_registre_sources_inactive_ck` ;
  - routes montées seules sur Express : sans filtre 109 sources ; domaine A 25, famille A01 7, sous-famille A01.01 2,
    preuve C 35, texte « hcp » 5 ; filtre invalide → 400 ; diagnostic de `MA-HCP-RGPH` : modalité `permanent`, motifs
    source, version, couverture, qualité, droits consultation / stockage / téléchargement, `execution: false` ; source
    inconnue → 404 ; usage inconnu → 400.
- **18 h 03** — `539718ae` : onglet Source lu en base, client, CSS, traductions, option `--registre-sources`, recette e2e
  étendue.
- **18 h 05 – 18 h 25** — vérifications complètes : `npm run typecheck` (tous les espaces de travail, 0 erreur) ;
  geodata-model 40 fichiers / 310 tests réussis ; API 1 264 tests réussis hors base, 1 échec corrigé
  (`sql-interpolation-garde` : boucle `UPDATE ${table}` remplacée par des requêtes écrites en entier), 34 suites refusées
  par la garde DB-3 comme sur `main` (aucune nouvelle suite SU-1 n'importe `db/client.ts`) ; web 269 fichiers réussis,
  1 échec corrigé (`design/plafonds` : `#fff` et le faux code couleur « #688 » d'un commentaire CSS) ; `npm run build`
  réussi. Commit `128cc2ef`.
- Non exécuté sur ce poste : recette `apps/web/e2e/geodata.mjs` (PostGIS absent, démon Docker indisponible) et contrôle de
  montée de version des migrations (`scripts/validation/migration-montee-version.mjs`) : à constater en CI.
| 2026-12-05 | 21 h 45 | Arbitrage de Roch : #706 gardée, #710 fermée. Contrôle « aucune perte » élément par élément : registre JSON identique (même blob), validation documentaire, onglet Source et diagnostic déjà couverts ; **reportés de #710** : `packages/geodata-model/src/analytique-environnement.ts` (preuve de résultat analytique, échantillonnage bilinéaire d'un champ régulier sans extrapolation ni NoData → 0, champ vectoriel est / nord) avec ses tests, et le refus de portée croisée dans les deux sens (une demande commune ne range pas sa copie en privé). Typecheck, tests (432), `check-module-deps` et build verts. |
