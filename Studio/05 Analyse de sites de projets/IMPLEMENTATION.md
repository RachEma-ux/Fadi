# Studio 05 dans Fadi

Depuis la Console Studio, ouvrir **05 Analyse de sites de projets**. L’adresse directe est `/studio/analyse-sites`. Les liens profonds acceptent un seul paramètre `onglet`, par exemple `/studio/analyse-sites?onglet=cadrer`. Les paramètres inconnus suivent l’écran de refus d’adresse du Studio.

Le [module React](../../apps/web/src/modules/studio/analyse-sites/AnalyseSites.tsx) est chargé à la demande. Le [globe](../../apps/web/src/modules/studio/analyse-sites/Globe.tsx) interroge le découpage publié par GeoData. Les points représentent le centre de l’emprise des unités et le contour sélectionné provient du service territorial. Rotation, zoom, sélection dans la liste ou sur le globe et recentrage sont locaux. L’onglet Données lit le registre et conserve son empreinte pour chaque référence retenue.

Le cadrage, les critères, la présentation et le récit forment un brouillon en mémoire. Exporter la configuration JSON avant de quitter la page. Pour la reprendre, ouvrir **Cadrer → Importer une configuration** et confirmer le remplacement. **Livrer** donne accès au dossier imprimable. Les paramètres et couleurs ne déclenchent aucun calcul.

## Rejouer les contrôles

Depuis la racine du dépôt installé :

```sh
npm run typecheck -w @fadi/web
npm run test -w @fadi/web -- src/modules/studio/analyse-sites src/modules/studio/console/cartes.test.ts src/modules/studio/routes-studio.test.ts
npm run build -w @fadi/web
```

Lancer le serveur web puis la recette navigateur. Les lectures d’authentification et de GeoData y utilisent des réponses de test.

```sh
BASE_URL=http://localhost:5173 node apps/web/e2e/studio05-analyse-sites.mjs
```

Pour contrôler le fichier de conception original avant une comparaison visuelle :

```sh
node 'Studio/05 Analyse de sites de projets/verifier-reference.mjs' /chemin/vers/Fadi-05-Analyse-de-sites-Maquette-interactive.html
```

## État de la recette

La navigation et les opérations locales sont exécutables. La fidélité visuelle reste à comparer au HTML approuvé, notamment les 45 images, les cinq polices et le catalogue Globe-Map. Les trois catégories interrogent le catalogue actif du compte via ASP-L03. La recette navigateur vérifie le filtrage avec des notices synthétiques. Les résultats scientifiques, le stockage serveur des études, les droits de publication et les échanges avec les autres modules restent à réaliser et à qualifier suivant le [plan](Fadi-05-Plan-Implementation.md).
