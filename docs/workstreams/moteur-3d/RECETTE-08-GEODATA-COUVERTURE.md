# GeoData · lot Mission Dot 08 — couverture des analyses

Le résultat geodata-analyse-superficie/2 conserve le contrat existant. Chaque unité a toujours sa propre aire d'intersection et sa référence, y compris lorsqu'elle touche seulement le bord. Ces aires **ne s'additionnent pas** pour mesurer la couverture. La surface hors couverture est la différence entre la zone et **l'union** polygonale des intersections. Calcul ellipsoïdal WGS 84 sur les géométries natives. Ce n'est ni une couverture réglementaire ni une estimation de population.

Un résultat de méthode 1 reste immuable et est signalé à recalculer. Au-delà de 5 000 unités candidates, l'analyse n'est pas enregistrée : 422 analyse_trop_unites, afin de ne pas publier une couverture partielle comme exacte. Pas de migration, pas de changement de droits, d'import, de carte ou de route d'export.

## Rejeu sur l'application

Sur une API dans un serveur **local** relié à une base PostgreSQL/PostGIS **jetable** et avec transport mail console, lancer :

    BASE_URL=http://127.0.0.1:3024 API_LOG=/chemin/journal-local node --import tsx apps/web/e2e/geodata-couverture-analyse-http.mts

Jeux entièrement synthétiques importés par les interfaces natives : superposition sur une moitié, deux moitiés contiguës, source disjointe et contact de frontière. Après déplacement de la zone, l'analyse conserve ses données, sa révision source et sa géométrie d'entrée et indique qu'un nouveau calcul est nécessaire. Le cas limite du plafond nécessite une source de référence dépassant le plafond d'import personnel, ou une fixture SQL jetable dédiée.

Cette recette vérifie la qualification géométrique avant transfert, pas la présence d'un flux Studio ni la disponibilité du P.118. Le registre, la carte versionnée et les contrôles existants restent les seules sources de provenance.
