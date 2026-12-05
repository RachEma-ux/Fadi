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
