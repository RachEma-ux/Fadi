# Colorgram CG-A — Mission

Lot CG-A du chantier Colorgram natif GeoData (Issue #692). Base `main@b446dbe8`, branche `claude/colorgram-cg-a`.

## Objet

Noyau **pur TypeScript** de Colorgram dans `packages/geodata-model/src/colorgram/` : types, palette V1, ambiances
(identifiants seulement), résolveur sémantique, historique de session et validation de réhydratation JSON. Aucun DOM,
aucun React, aucune API, aucune base, aucune donnée.

## Responsables

- **Codex 1** : audit ciblé et diff initial du noyau (#692, `[PATCH 1/3]` à `[PATCH 3/3]`, SHA-256 `23c66ec5…b578`),
  intégré tel quel au commit `11d33581`.
- **Claude** : revue critique contre le contrat d'intégration, corrections, tests de propriétés et d'entrées hostiles,
  documentation et intégration.

## Références

- Contrat d'intégration Colorgram V1 du 5 décembre 2026 (sections 4, 5 et 10), transmis dans #692.
- Décisions du maître d'ouvrage (section 11, validée le 5 décembre 2026 à 17 h 41, heure suisse) : cinq rôles
  (`ground`, `vegetation`, `roads`, `buildings`, `studyBoundary`), défauts versionnés, 23 ambiances, 120 palettes
  originales, favoris privés ; plafond de 80 instantanés ; trois actions distinctes Appliquer / Enregistrer la carte /
  Enregistrer la palette ; couches thématiques, fonds tiers, légendes et matériaux BIM protégés.
- D-GD-32 et D-GD-55 (coloration par indicateur existante) préservés : le noyau n'importe ni `classification.ts`, ni
  `categories.ts`.
- D-GD-29 : les ambiances et palettes de démonstration sont des données ; leur stockage relève de CG-C. Le modèle
  n'expose que les 23 identifiants d'ambiance ; les paramètres de génération sont fournis par l'hôte.

## Fichiers réservés

`packages/geodata-model/src/colorgram/` et **une ligne** d'export dans `packages/geodata-model/src/index.ts`.
Documentation : ce dossier, plus une courte section à la fin de `docs/workstreams/geodata/STATUS.md` et `HANDOFF.md`.

## Hors périmètre

Interface (CG-B), stockage et API (CG-C), recette T1–T17 (CG-D), adaptateurs 2D / 3D, export et Studio (CG-E).
