# Recette ASP-L12 (QA-22)

Le panneau Comparer appelle les routes GeoData zones, catalogue et ratios-spatiaux du lot L05. Chaque variante est un périmètre versionné, chaque critère un indicateur surfacique choisi explicitement. La base de comparaison est commune par critère. La méthode affiche les valeurs originales en pourcentage et leur provenance. Les contraintes restent actives lorsque leur panneau est replié.

Trois tests Vitest couvrent l’invariance à l’ordre, les égalités, la sensibilité des poids, le veto à poids nul, les entrées manquantes et les poids invalides. Chromium 156.0.8078.79 valide les composants React, le basculement du classement et un veto avec quatre réponses HTTP simulées. Le contrôle TypeScript ciblé passe. Le superviseur exécute la compilation du produit assemblé.

Commandes depuis le worktree :

    node_modules/.bin/vitest run apps/web/src/modules/studio/analyse-sites/comparaison.test.ts --maxWorkers=1
    CHROMIUM_PATH=/usr/bin/chromium node docs/workstreams/studio05/ASP-L12/recette-navigateur.mjs

Le moteur de comparaison exploite les emprises de couches qualifiées pour les hypothèses choisies. Les autres grandeurs spécialisées restent ouvertes. La vérification avec des sources privées réelles relève de la préproduction.


## Sauvegarde et lecture d’une comparaison

La configuration L03 conserve les trois emplacements de variante, chaque périmètre et sa révision, les quatre couches et leurs versions, le sens et les seuils. Les poids restent dans le champ existant de la configuration. Les anciens brouillons ouvrent des sélections vides. Une révision obsolète demande une sélection explicite avant recalcul.

« Figer la lecture de comparaison » ajoute la lecture au brouillon. Enregistrer l’étude en crée une révision L03. Le contrat public est `Configuration.comparaison?: ComparaisonEtude`, format `studio05.comparaison-emprises/1`. La lecture facultative `studio05.lecture-comparaison/1` appartient à cette révision d’étude. Elle conserve les mesures, les entrées versionnées, la méthode, l’empreinte de source, la période, les poids, les contributions, l’ordre et les motifs des absences. Le parseur partagé de L03 reproduit le calcul et rejette les preuves décalées et les scores altérés. Un instantané importé reste une déclaration dont les sources et les permissions doivent être revérifiées pour publication.

Cinq tests Vitest passent. Chromium vérifie également le gel et la réouverture du contrat avec une révision de zone désormais indisponible, sans réémettre de calcul. Les réponses HTTP du navigateur sont simulées. La persistance sur PostgreSQL avec accès privé réel reste dans la recette L03 et préproduction.

    node_modules/.bin/vitest run --maxWorkers=1 packages/domain-model/src/studio05-comparaison.test.ts apps/web/src/modules/studio/analyse-sites/comparaison.test.ts
