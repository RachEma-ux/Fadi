# Recette ASP-L12 (QA-22)

Le panneau Comparer appelle les routes GeoData zones, catalogue et ratios-spatiaux du lot L05. Chaque variante est un périmètre versionné, chaque critère un indicateur surfacique choisi explicitement. La base de comparaison est commune par critère. La méthode affiche les valeurs originales en pourcentage et leur provenance. Les contraintes restent actives lorsque leur panneau est replié.

Trois tests Vitest couvrent l’invariance à l’ordre, les égalités, la sensibilité des poids, le veto à poids nul, les entrées manquantes et les poids invalides. Chromium 156.0.8078.79 valide les composants React, le basculement du classement et un veto avec quatre réponses HTTP simulées. Le contrôle TypeScript ciblé passe. Le superviseur exécute la compilation du produit assemblé.

Commandes depuis le worktree :

    node_modules/.bin/vitest run apps/web/src/modules/studio/analyse-sites/comparaison.test.ts --maxWorkers=1
    CHROMIUM_PATH=/usr/bin/chromium node docs/workstreams/studio05/ASP-L12/recette-navigateur.mjs

Le moteur de comparaison exploite les emprises de couches qualifiées pour les hypothèses choisies. Les autres grandeurs spécialisées et la sauvegarde des choix de périmètres, couches et seuils de comparaison restent ouvertes. La vérification avec des sources privées réelles relève de la préproduction.
