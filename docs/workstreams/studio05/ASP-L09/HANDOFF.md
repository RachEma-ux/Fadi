# Intégration ASP-L09

Prendre le commit fonctionnel du lot au-dessus de L04. En cas de conflit dans AnalyseSites, monter ChampEnvironnement pour l’index de famille 10. Préserver la clé privée studio05-contexte-prive de L04.

- Modèle : `npm run typecheck -w @parcours/geodata-model`.
- Métier : `node_modules/.bin/vitest run --maxWorkers=1 packages/geodata-model/src/{contexte-champ,champs-recit,analytique-environnement}.test.ts`.
- Navigateur : lancer Vite dans apps/web, puis `CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://127.0.0.1:5509 node apps/web/e2e/studio05-environnement.mjs`.
- CI PostgreSQL : apps/api/src/routes/geodata-champs.test.ts avec la garde DB-3.
- Préproduction : choisir un champ effectivement autorisé, vérifier son rapport qualité et lire un point dans son repère.
