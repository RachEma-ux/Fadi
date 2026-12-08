# Plan d’exécution

1. Relire le contrat de zone GeoData avec L04. La géométrie entrante est en EPSG:4326 et porte une révision. Conserver la différence entre une surface calculée et une surface déclarée.
2. Calculer la couverture descriptive dans PostGIS sur des géométries métriques projetées en EPSG:6933. Intersecter le périmètre avec chaque objet de la couche puis unir les intersections. Les surfaces entre catégories de couches distinctes restent indépendantes.
3. Vérifier le droit de calcul et la version consultable puis figer les lectures dans une transaction. Renvoyer les entrées identifiables et les refus sans divulguer un objet d’un autre espace.
4. Raccorder la famille 06 à un calcul explicite. Garder la précision du calcul dans le résultat et limiter l’arrondi d’affichage à deux décimales.
5. Éprouver le calcul en SQL natif avec trous, chevauchements, doublons et lacunes. Tester les branches de refus et la lecture de provenance dans le navigateur. Remettre le raccord L01 au superviseur.
