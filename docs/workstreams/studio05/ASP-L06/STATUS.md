# ASP-L06 / J2 · État du raccord

Le plan est visé sur `e683ea7b899daa31e6149554eb5ec5c34e8a6f52`, tête d’intégration d’ASP-L05. La maquette Présenter est visée pour la suite des sous-parties 1 et 2. [Plan](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877765430) · [Ordre du lot](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877827823) · [Visa du coordinateur](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877842970)

## Sous-parties 1 et 2

- Le registre projette les 36 lignes de la matrice d’audit. La projection conserve l’état documentaire, les prérequis, le producteur ou sa limite, les rendus et leurs preuves. Le contrôle Vitest compare chaque champ au CSV. Pour régénérer, exécuter `node --experimental-strip-types apps/web/scripts/generer-registre-gde.ts`. [Matrice GDE](../../../../Studio/Fadi-Studio-V3-Matrice-GDE.csv)
- Situation dans Analyser affiche le contour Plan 2D de la zone d’étude retenue lorsque l’API Zones personnelle renvoie la paire exacte. Une zone hors de la liste native de 500 zones, modifiée, archivée ou illisible laisse le plan indisponible. L’échelle du contour est indicative. La légende analytique affiche l’état non qualifié. Le contrôle de révision du dossier continue de régir son export.
- Le helper de représentation utilise les schémas `studio.analysis-result/1` et `studio.representation/1`. Il lie un résultat exact validé et révise l’affichage en gardant les couples et l’ordre des références. Un affichage équivalent conserve la révision courante. Le contour Situation constitue une lecture du contexte. Le ratio L05 vit en mémoire et attend une identité de résultat persistante pour un raccord versionné.

## Colorgram et suite

Les limites retenues sont celles de GeoData, avec 80 instantanés d’historique, 200 palettes et 80 caractères par nom. Le plan Studio prévoyait 40 instantanés, 20 palettes et 60 caractères. Le coordinateur a visé l’utilisation des limites natives et d’un seul moteur. Eau reste en lecture seule pour les sources qui ne fournissent pas le rôle natif. La voie G2 porte le rôle partagé et le contrat de légende effective. [Arbitrage Colorgram](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877842970)

## Preuves

Les trois suites Web ciblées totalisent 18 tests verts. Les deux suites du contrat d’étude et de représentation totalisent 10 tests verts. Le build Web/API, les frontières et la recette `studio05-analyse-sites.mjs` passent sur la branche. La maquette déjà visée a été vérifiée dans Chromium à 1 440, 390 et 360 px. La vérification de fusion sur `main@0d0d3d21` passe.

La recette Terrain L04a est rouge à l’ouverture de Ratios, à l’identique sur la base L05 propre. DB-3 reste une vérification en CI. [Signalement Terrain](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878069189)
