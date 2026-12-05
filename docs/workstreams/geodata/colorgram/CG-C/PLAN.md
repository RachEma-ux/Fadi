# Colorgram CG-C — Plan

| # | Étape | État | Preuve |
|---|---|---|---|
| 1 | Audit : `cartes.ts` (écriture atomique sous `espace_id` et révision attendue, 409), `exports.ts`, archive des fichiers, registre des prix (modèle de chargement), garde SQL, DB-3, schéma-écart | Fait | HISTORIQUE |
| 2 | Migration `0028_geodata_colorgram.sql` (expand pur) | Implémenté | lint des migrations vert ; appliquée sur PostgreSQL 16 jetable avec tables d'appui |
| 3 | `lib/geodata/colorgram.ts` : contrôles (liste blanche), formats du catalogue, chargeur idempotent | Implémenté | `colorgram.test.ts` (14 tests) ; chargeur rejoué sur PostgreSQL 16 jetable |
| 4 | Routes `/geodata/api/colorgram/*` ; `colorgram` dans `POST/PUT /cartes`, duplication | Implémenté | `geodata-colorgram.test.ts` (10 tests, garde DB-3 : non exécutée ici) |
| 5 | Chaîne d'import : rôle `colorgram`, chargement après l'archive | Implémenté | `archive-fichiers.test.ts` |
| 6 | Fichiers du catalogue remplis : 23 ambiances, 120 palettes de démonstration, extraites de la maquette du maître d'ouvrage et sourcées par entrée | Implémenté | `colorgram.test.ts` (HEX recalculés depuis l'algorithme de la maquette) |
| 7 | Client `apiColorgram` (web) | Implémenté | `client-colorgram.test.ts` (2 tests) |
| 8 | CI verte, revue, fusion | À faire | — |

## Format des fichiers du catalogue (pour Codex 1)

`docs/geodata/sources/colorgram/ambiances.json` :

```json
{ "schema": "fadi.geodata.colorgram.ambiances/1", "version": "…", "source": { "libelle": "…", "licence": null },
  "ambiances": [ { "id": "Night", "hue": 230, "saturation": 30, "lightness": 20 } ] }
```

`id` dans les 23 identifiants de `COLORGRAM_MOODS`, sans doublon ; `hue` ∈ [0, 360[, `saturation` et `lightness` ∈ [0, 100].

`docs/geodata/sources/colorgram/palettes-demonstration.json` :

```json
{ "schema": "fadi.geodata.colorgram.palettes/1", "version": "…", "source": { "libelle": "…", "licence": null },
  "palettes": [ { "id": "demo-001", "nom": "…", "publieeLe": "2026-12-05", "palette": { "schemaVersion": 1, … } } ] }
```

`palette` = `PaletteV1` valide (`validatePalette`), **aucune couleur verrouillée** ; `id` `[A-Za-z0-9_.-]{1,100}` unique ;
`publieeLe` réelle ou `null` (pas de date fictive) ; 500 palettes au plus. Un fichier invalide ne charge rien.
