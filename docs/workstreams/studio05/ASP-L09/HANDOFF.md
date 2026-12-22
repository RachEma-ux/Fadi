# Reprise ASP-L09

La famille 11 est montée sur la pile Studio 05 (ASP-L05, L06, L13 à L15). ASP-L07 et L08 se branchent à côté dans AnalyseSites.tsx. Le contexte utilise `GET /geodata/api/champs/:id?revision=…&vue=contexte`. La lecture chiffrée utilise la route `/echantillon` native avec la même révision. Les deux lectures repassent par la qualification GeoData.

- Rejouer les tests `contexte-champ.test.ts`, `champs-recit.test.ts` et `analytique-environnement.test.ts` dans `packages/geodata-model`.
- Rejouer `node apps/web/e2e/studio05-environnement.mjs` contre le build Web. Le scénario couvre l’échantillonnage explicite, zéro, NoData, hors période ou emprise, résolution, refus de lecture et révision divergente.
- Les assertions ajoutées à `geodata-champs.test.ts` utilisent la cible attestée DB-3 en CI.
- [Plan Studio 05](../../../../Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md) · [Visa de la maquette](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895310189)
