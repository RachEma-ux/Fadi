# ASP-L03 · état de J0

| Critère | Preuve ou dépendance |
| --- | --- |
| Brouillon et compte | PostgreSQL conserve une ligne immuable par révision applicative. Lecture et écriture filtrent le propriétaire connecté. L’interface conserve les champs non soumis, la vue, la famille, les couleurs, le récit, le pays, la notice et les paramètres de caméra. |
| Concurrence et reprise | Écriture conditionnelle transactionnelle, conflit 409, copie explicite. Une clé de création permet de rejouer une création interrompue. Le scénario Chromium recharge la page puis provoque un conflit et vérifie la saisie. Il utilise des réponses HTTP de recette. |
| Catalogue épinglé | Les routes de découverte et de lecture conservent la révision du catalogue et de sa géométrie. Le gestionnaire lie une version GeoData publique consultable et stockable à un fichier GeoData archivé portant la même source et la même empreinte. Une révision possède son archive adressée par empreinte. Une révision différente portant les mêmes identifiants reçoit 409. |
| Contrôles locaux | 15 assertions Vitest sur la configuration et les préfixes API, 8 tests de migration et 7 tests du chargeur d’archives. Contrôles de types API/web et compilation API réussis. Smoke SQL PostgreSQL 16.16 sur tables parentes minimales dans un conteneur éphémère sans réseau. Les assertions SQL exercent le filtre propriétaire et la révision obsolète. |
| Tests HTTP PostgreSQL | Trois scénarios d’intégration écrits. La collecte locale refuse la cible avec `TARGET_REQUIRED`. La CI attestée doit exécuter les écritures concurrentes, la double importation v1/v2 et la révocation. |
| Migration du prototype | L’import du format `studio05-brouillon/1` accepte les dossiers antérieurs au globe. La réhydratation complète du format distinct `fadi05-prototype` reste ouverte. Le manifeste donne le marqueur de format et la version, sans fournir le document exporté de référence. |
| Données | Aucun catalogue source réel importé dans cet environnement. La normalisation complète du catalogue de référence attend son import qualifié. |
