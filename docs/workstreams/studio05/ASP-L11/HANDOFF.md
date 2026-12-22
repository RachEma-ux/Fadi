# Reprise ASP-L11

Base `9b04bffb`. Migration `apps/api/src/db/migrations/0125_studio05_scenarios.sql`, projecteur `apps/api/src/lib/studio05-scenarios.ts`, routes `apps/api/src/routes/studio05-scenarios.ts` (sources montées dans `app.ts` sous `/studio05/api/scenarios`, reçus montés dans le routeur des études), composant `apps/web/src/modules/studio/analyse-sites/ScenariosSite.tsx` dans `PersistanceEtude.tsx`.

- Tests API : depuis apps/api, `../../node_modules/.bin/vitest run --maxWorkers=1 src/lib/studio05-scenarios.test.ts src/routes/studio05-scenarios.test.ts`.
- Base : `npm run db:migrate` sur une base jetable, puis `psql -v ON_ERROR_STOP=1 -f docs/workstreams/studio05/ASP-L11/recette-postgres.sql` en rôle d’administration.
- Recette : servir apps/web/dist, puis `BASE_URL=… node apps/web/e2e/studio05-scenarios.mjs` (`OUT=…` pour les captures).
- En préproduction, avec deux comptes et une source de chaque module : vérifier le refus après retrait du droit d’export et la relecture d’un segment figé après évolution de la source.
- Une recommandation de modification transmise aux auteurs relève d’ASP-L14.
