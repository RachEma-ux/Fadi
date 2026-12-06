# SU-6 — plan

| Sous-lot | Contenu | État |
| --- | --- | --- |
| SU-6a | Contrats purs `champs-recit.ts` + tests (9) ; exports `geodata-model` | Fusionné (#723) |
| SU-6b | Migration 0033 `geodata_champs` / `geodata_recits` ; `lib/geodata/champs.ts` (reconstruction, qualification, chargement) ; `routes/geodata/champs.ts` ; `docs/geodata/sources/champs/champs.json` livré vide | Implémenté |
| SU-6c | Couche de champ et lecteur de récit dans GeoData, niveaux affichés, recette e2e | À faire après SU-6b et CG-E |

## Règles de niveau (décision SU-6, voir HISTORIQUE)

| Niveau | Condition (déduite, jamais déclarée) | Rendu permis |
| --- | --- | --- |
| E0 illustratif | preuve incomplète, nature `scenario`, référence inconnue ou périmée | schéma seulement : ni valeur, ni légende chiffrée, ni animation |
| E1 indicatif | preuve complète, nature `estimated` ou `derived` | valeurs et légende, pas d'animation |
| E2 modélisé | preuve complète, nature `modelled` | valeurs, légende, animation |
| E3 observé | preuve complète, nature `observed` ou `official` | valeurs, légende, animation |

Le niveau d'un rendu ou d'une étape de récit est celui de son entrée la plus faible.

## Contrôles

`npx vitest run --root packages/geodata-model src/champs-recit.test.ts` ; `npm run typecheck` ; `npm test` ; `npm run build`.
