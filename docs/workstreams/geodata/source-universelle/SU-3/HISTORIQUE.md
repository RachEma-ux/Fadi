# SU-3 — Historique

Heures en heure suisse (Europe/Zurich).

| Date | Heure | Fait |
| --- | --- | --- |
| 2026-12-05 | 17 h 30 | Lecture des consignes, du programme et de l'existant ; branche avancée sur `main@b446dbe8`. Constat : base partagée `sites_projet` existante, lecteur KML de la Planche hors frontières de GeoData, `init.sql` gelé (migrations versionnées). |
| 2026-12-05 | 17 h 50 | `b26737c7` — modèle pur `site-prive.ts` (site, périmètres déclarés, validation, centre, cercles, sorties réseau et décision) et lecteur `kml-site.ts` (KML, KMZ stocké / compressé, choix des polygones) ; 10 tests sur fixtures synthétiques. |
| 2026-12-05 | 17 h 55 | `91e3d844` — migration `0023_geodata_sites.sql`, routes `/geodata/api/sites`, intergiciel de garde, refus dans `ClientServiceDistant` ; test de la garde dans `distant.test.ts` ; suite DB-3 `geodata-sites.test.ts` ajoutée à `check-api-tests-db3.mjs`. |
| 2026-12-05 | 18 h 05 | `81ac7633` — volet « Site de projet » (mini-barre, Alt+B), dessin, reprise de zone ou d'emplacement, calque du site masqué à l'export, puce « Site privé actif », `en.json`, tests de barre, de raccourcis et d'indépendance. |
| 2026-12-05 | 18 h 17 | `ce8cd72e` — requêtes SQL sans interpolation (garde BD-2.5), couleurs existantes (cliquet Design). Typecheck, tests et build relancés. |
| 2026-12-05 | 18 h 25 | Documentation du lot, sections SU-3 de `STATUS.md` et `HANDOFF.md`. |
| 2026-12-05 | 18 h 25 | Superviseur : migration renumérotée `0025_geodata_sites.sql` (0023 et 0024 pris par SU-1, fusionné avant). |
