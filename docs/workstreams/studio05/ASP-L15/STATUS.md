# ASP-L15 · Résultat Studio 05 versionné et relisible

Le plan est visé par le coordinateur (décisions D1 à D5, migration 0119 attribuée). Les tranches a, b et c sont livrées côté serveur ; les tranches d (web) et e (raccord L14) attendent une maquette visée.

## Tranches serveur

- **L15a.** La migration 0119 crée `studio05_resultats` et `studio05_representations`, rattachés à la révision d’étude, figés par déclencheur sauf la cascade de purge du compte. `resultatDepuisRatio` (domain-model) met une mesure L05 qualifiée sous `studio.analysis-result/1`, révision « 1 ». La couverture reste `null` : une seule couche ne dit pas où la donnée manque.
- **L15b.** `POST /studio05/api/studies/:id/versions/:revision/resultats` reçoit seulement les entrées (révision de zone, version exacte de couche) et un affichage. Le serveur recalcule la mesure avec `calculerRatioSpatial`, partagée avec la route en mémoire L05. `GET /studio05/api/studies/:id/resultats/:resultatId` rend la ligne figée au propriétaire.
- **L15c.** `POST /studio05/api/studies/:id/resultats/relecture` rend, carte par carte, `disponible` ou `indisponible` avec un motif du récit (`absent`, `zone_divergente`, `empreinte_divergente`, `indisponible`, `preuve_alteree`). La relecture légère contrôle propriété, révision de zone, version et droits ; la relecture forte recalcule et compare aux valeurs enregistrées.

## En attente

- L15d : action « Enregistrer la mesure » dans les ratios spatiaux, branche `resultat` de `vueCouranteRecit` et `relireRecit`. Maquette PNG d’abord.
- L15e : garde de publication L14 (relecture forte) et lecture des résultats enregistrés par le rapport.
