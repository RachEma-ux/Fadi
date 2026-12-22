# Mission #682, lot 17 — l'exemple P.118 du dépôt, de l'import au plan natif

Complète la recette GDE-L13 (`gde-p118.mjs`), qui importe des couches qualifiées : celle-ci part du seul exemple du dépôt.

L'exemple de Fadi est une référence protégée et versionnée. Le fichier apps/api/src/data/examples/p118-parcel.json (provenance documentée, version 8.19.0 ; blob 41267624) contient les quatre bornes WGS84 déjà calculées. Il n'est donc pas nécessaire de numériser une image, choisir de nouvelles bornes ou inventer un terrain. Le document d'origine dit « Lambert » sans numéro EPSG ; EPSG:26191 est l'hypothèse documentée pour la transformation d'orientation géographique. Il n'y a pas de datum vertical opérationnel dans cette recette.

Le script émet uniquement une **zone indicative d'exemple dans l'espace privé de test** à partir de ces coordonnées, en conservant version et empreinte d'entrée. L'exemple importé ne crée pas automatiquement une zone GeoData. Ne pas assimiler le témoin à un jeu SIG officiel/admis en préproduction ou à une validation de limite cadastrale. L'aire Lambert, la contenance inscrite et l'aire géométrique GeoData restent des champs distincts.

## Recette reproductible

API sur boucle locale, PostgreSQL/PostGIS jetables, transport mail console :

    BASE_URL=http://localhost:3001 API_LOG=/chemin/journal node --import tsx apps/web/e2e/p118-diagramme-source-native-http.mts

Le banc suit l'inscription, la référence protégée, les variantes Studio, les étapes Parcours, la création explicite de la zone puis sa relecture et la production du plan natif. Les coordonnées ne sont pas dupliquées dans le script : il lit le fichier versionné du dépôt. Aucun chargement fournisseur ou compte réel, ni publication.

## Ce que cette recette ne certifie pas

Les variantes BIM de l'exemple, le plan et la zone existent dans le même banc, mais ne sont pas encore reliés par IF‑001. Pas d'altitudes, d'axonométrie P.118, de contrôles métier d'urbanisme, d'export géographique à des tiers ou de validation au navigateur. L'intégration transversale T11 et la recette de déploiement T12 exigent encore les sources effectivement autorisées, les droits vérifiés, le rendu et les contrôles dans l'environnement cible. Une capture d'écran ou un autre jeu synthétique ne remplace pas ces preuves.
