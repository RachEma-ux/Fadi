# Voie C · LIV-021 · Impact sur le relief et admission du semis

[Mandat du 26 décembre](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8078785928) · [Suite autorisée](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8079070286) · [Plan](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8079743078)

Porter le [pilote Dot 10](https://github.com/RachEma-ux/Fadi/commit/5c5f2133f8debcdeb2b6aa11c8f592e3d2387712) sur `86129c8e13f7f905bdd2e9f40127ed6ed0deff62` avec le repère du lot 05. Le terrain, la sélection et le modèle paramétrique restent ceux des hôtes. Le lot livre deux contrôles de modèle sans écran ni commande.

## Contrats à vérifier

- Dans `packages/sandbox-planche-model/src/impact-terrain-site.ts`, saisir la révision de Planche, l’occurrence de terrain et les versions des sources à l’impact natif. Avant de retenir la réponse, revérifier ces données dans le modèle courant. En cas d’écart, rejeter la réponse et refaire la visée. Préserver la désignation et le GlobalId de la maquette.
- Dans `packages/atelier-model/src/terrain-site-topologie.ts`, n’admettre que les semis sans lacune dont les triangles concordent avec ceux de l’Atelier. Accepter un autre ordre ou une orientation inverse, refuser une autre diagonale. Garder la référence initiale en cas de refus. La validation de repère et de datum précède l’appel.
- Exposer les fonctions dans les deux index publics, chacun en fragment séparé. Aucun stockage nouveau, aucune dépendance ajoutée.

## Vérification

Tests unitaires à côté des contrôles et [recette de superposition](../../docs/workstreams/moteur-3d/RECETTE-10-TERRAIN-SUPERPOSITION.md) par les points d’entrée des deux paquets. Contrôler le trou central, les réponses périmées, le refus du datum incompatible et la relecture du GlobalId dans l’IFC. Les témoins sont synthétiques.
