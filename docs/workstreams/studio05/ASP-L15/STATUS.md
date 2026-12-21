# ASP-L15 · Résultat Studio 05 versionné et relisible

Le plan est visé par le coordinateur (décisions D1 à D5, migration 0119 attribuée). Les tranches a, b et c sont livrées côté serveur, la tranche d côté web (maquette visée le 21.12.2026) ; la tranche e (raccord L14) reste à faire.

## Tranches serveur

- **L15a.** La migration 0119 crée `studio05_resultats` et `studio05_representations`, rattachés à la révision d’étude, figés par déclencheur sauf la cascade de purge du compte. `resultatDepuisRatio` (domain-model) met une mesure L05 qualifiée sous `studio.analysis-result/1`, révision « 1 ». La couverture reste `null` : une seule couche ne dit pas où la donnée manque.
- **L15b.** `POST /studio05/api/studies/:id/versions/:revision/resultats` reçoit seulement les entrées (révision de zone, version exacte de couche) et un affichage. Le serveur recalcule la mesure avec `calculerRatioSpatial`, partagée avec la route en mémoire L05. `GET /studio05/api/studies/:id/resultats/:resultatId` rend la ligne figée au propriétaire.
- **L15c.** `POST /studio05/api/studies/:id/resultats/relecture` rend, carte par carte, `disponible` ou `indisponible` avec un motif du récit (`absent`, `zone_divergente`, `empreinte_divergente`, `indisponible`, `preuve_alteree`). La relecture légère contrôle propriété, révision de zone, version et droits ; la relecture forte recalcule et compare aux valeurs enregistrées.

## Tranche web

- **L15d.** Dans les ratios spatiaux, « Enregistrer la mesure » envoie les seules entrées à L15b par `enregistrerMesureEtude` (recit-raccord) : le panneau ne parle qu’à GeoData. Sans étude enregistrée, le bouton reste inactif avec son aide. Une fois la mesure conservée, « Ajouter au récit » crée une carte `resultat` à titre vide, et « Ajouter la vue au récit » la cite tant que la dernière vue d’Analyser est cette mesure. `relireRecit` relit la carte par L15c dans l’étude enregistrée ; l’éditeur montre la valeur et sa jauge, le lecteur les quatre valeurs enregistrées et leur origine, sans recalcul. La relecture rend aussi la date d’enregistrement et la provenance.

## Suites de revue (P3)

- **P3-2, TRUNCATE.** Pas de déclencheur par instruction : le rôle applicatif n’a pas le droit TRUNCATE (retiré par init.sql, absent des droits par défaut), le propriétaire pourrait retirer le déclencheur, et la remise à zéro des suites sur base passe par TRUNCATE … CASCADE. La suite DB-3 vérifie l’absence du droit sur les deux tables.
- **P3-4, zone hors étude.** Le serveur n’enregistre une mesure que sur une zone retenue par la révision (zone d’étude, contexte ou comparaison du contexte de site) : sinon 409 `zone_outside_study`.
- **P3-5, révision passée.** Seule la révision courante reçoit une mesure : sinon 409 `revision_conflict`. L’étude est lue en partage, un enregistrement concurrent fait rejouer la transaction une fois. Un rejeu de la même requête reste rendu à l’identique.
- **P3-6, repère.** La géométrie citée garde son repère de stockage, WGS 84 (`geographic`, `OGC:CRS84`), comme les périmètres du contexte de site. La projection de calcul EPSG:6933 appartient à la méthode (`PROJECTION_RATIO_SPATIAL`) et reste affichée avec elle.

## En attente

- L15e : annulé, couvert par la publication L14 (relecture forte des cartes résultat).
