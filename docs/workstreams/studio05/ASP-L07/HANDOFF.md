# Reprise ASP-L07

Base `9b04bffb`. Composant `apps/web/src/modules/studio/analyse-sites/SoleilSite.tsx`, noyau pur `soleil.ts`, textes `messages-soleil.ts`, styles `soleil.css`.

- Tests : depuis apps/web, `../../node_modules/.bin/vitest run --maxWorkers=1 src/modules/studio/analyse-sites/` ; depuis la racine, `node_modules/.bin/vitest run --maxWorkers=1 packages/sandbox-planche-model/src/soleil-l5.test.ts`.
- Recette : servir apps/web/dist, puis `BASE_URL=… node apps/web/e2e/studio05-soleil.mjs` (`OUT=…` pour les captures).
- Pour activer la durée d’exposition, fournir la silhouette du récepteur exact, le repère vertical commun et les révisions des obstacles et du récepteur ; `courseSite` les exige toutes. L’irradiation demande une méthode énergétique distincte, hors de ce lot.
- Le maintien du résultat après fermeture relève de la persistance du parcours global.

## Reprise après le correctif du 22.12.2026

- Le motif plié est partagé : `apps/web/src/modules/studio/analyse-sites/SectionPliee.tsx` et `section-pliee.css`.
- Si le modèle de site reçoit un jour un fuseau, le reprendre comme valeur initiale ; jamais de défaut silencieux.
