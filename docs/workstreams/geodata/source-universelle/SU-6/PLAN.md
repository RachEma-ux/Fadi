# SU-6 — plan

| Sous-lot | Contenu | État |
| --- | --- | --- |
| SU-6a | Contrats purs `champs-recit.ts` + tests (9) ; exports `geodata-model` | Fusionné (#723) |
| SU-6b | Migration 0033 `geodata_champs` / `geodata_recits` ; `lib/geodata/champs.ts` (reconstruction, qualification, chargement) ; `routes/geodata/champs.ts` ; `docs/geodata/sources/champs/champs.json` livré vide | Fusionné (#732) |
| SU-6c | Volet « Champs et récits » (Alt+F, mini-barre) : couches qualifiées, niveau affiché, couche sur la carte (repère géographique seulement, emprise seule en E0), animation E2 / E3, lecture au point, lecteur de récit ; `champs-ops.ts` pur + tests ; recette `geodata.mjs` | Implémenté |

## Règles de niveau (décision SU-6, voir HISTORIQUE)

| Niveau | Condition (déduite, jamais déclarée) | Rendu permis |
| --- | --- | --- |
| E0 illustratif | preuve incomplète, nature `scenario`, référence inconnue ou périmée | schéma seulement : ni valeur, ni légende chiffrée, ni animation |
| E1 indicatif | preuve complète, nature `estimated` ou `derived` | valeurs et légende ; animation seulement pour une estimation dont chaque pas a sa période (décision du 25 décembre 2026, `CHAMPS-DEPUIS-VERSION.md`) |
| E2 modélisé | preuve complète, nature `modelled` | valeurs, légende, animation |
| E3 observé | preuve complète, nature `observed` ou `official` | valeurs, légende, animation |

Le niveau d'un rendu ou d'une étape de récit est celui de son entrée la plus faible.

## Contrôles

`npx vitest run --root packages/geodata-model src/champs-recit.test.ts` ; `npm run typecheck` ; `npm test` ; `npm run build`.
