# Intégration ASP-L13

Appliquer le commit fonctionnel après le shell L03 et garder les familles des autres lots dans AnalyseSites. Le paquet sandbox-planche-model expose le chemin navigation-c2, à conserver avec le chemin solaire de L07 lors de la fusion. Les nouvelles cartes sans résultat épinglé sont des vues de travail. Lorsque le producteur expose une représentation et un résultat immuables, leurs deux références sont requises ensemble dans scene.analyse.

Depuis la racine du dépôt :

```sh
node_modules/.bin/vitest run --maxWorkers=1 packages/sandbox-planche-model/src/lecteur-presentation.test.ts apps/web/src/modules/studio/analyse-sites/configuration.test.ts
node_modules/.bin/tsc --noEmit -p packages/domain-model
CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://localhost:5513 node apps/web/e2e/studio05-recit.mjs
```

Le dernier contrôle attend le serveur web. Rejouer les tests avec la persistance L03 et des données autorisées sur la cible de recette.
