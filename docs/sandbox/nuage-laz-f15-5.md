# F15.5 — Nuages de points dans Planche

## LAZ et provenance

Le décodeur est **laz-perf 0.0.7**, sous licence **Apache-2.0**. Le paquet npm est versionné et livré avec le build Fadi. Son WASM pour Worker est chargé depuis les ressources locales de l'application, uniquement à l'ouverture d'un LAZ qualifié. Il n'y a ni CDN ni décodage dans le paquet modèle. Le Worker rend des tableaux de points et de couleurs, pas un LAS décompressé de la taille de l'original.

- Commit npm : [d0d3047e05221421fa0b02b3da4e93797edb2c52](https://github.com/hobuinc/laz-perf/tree/d0d3047e05221421fa0b02b3da4e93797edb2c52).
- [Tarball npm](https://registry.npmjs.org/laz-perf/-/laz-perf-0.0.7.tgz), SHA-256 : `7585aa5e425443c639a2580548ebb8c3eed3124bacd7eebbf3ab0fbde2d8e0c4`. Les 21 fichiers n'incluent pas la licence ; la [licence distribuée](../../../apps/web/public/licences/laz-perf-0.0.7.txt) reproduit COPYING du commit npm ; les [mentions jointes](../../../apps/web/public/licences/laz-perf-0.0.7-NOTICE.txt) conservent les clauses de redistribution des sources BSD incluses.
- Compatibilité LAZ : formats de point **0, 1, 2, 3, 6, 7, 8**. Les formats compressés **4, 5, 9, 10** (formes d'onde) sont refusés avant chargement du codec, avec la solution d'ouvrir le **LAS non compressé**. Les LAS de ces formats restent lisibles. E57 reste hors périmètre.
- LAZ et LAS partagent la lecture de l'en-tête, l'échantillonnage, les transformations d'échelle/décalage et la lecture RGB. Aucun changement d'unité automatique : Planche conserve l'unité lue dans la fiche de référence, validée par la personne. L'original compressé est archivé tel quel sous son vrai format.
- Les quatre petits fichiers de recette sont synthétiques et publiés sous **CC0-1.0**. Les deux paires LAS/LAZ ont été produites avec laspy 2.6.1 et lazrs 0.7.0 : LAS 1.2 / format 3 et LAS 1.4 / format 7. Elles reprennent quatre coordonnées signées et quatre triplets RGB 16 bits, avec les mêmes facteurs, décalages et unités.

## Interface

Boîte et polygone restent deux modes. Le polygone garde les points sur le contour, refuse croisements et doublons, et se dessine dans le plan horizontal de la tranche. Les indices RGB sont ceux de la même sélection que les coordonnées après échantillonnage et recadrage. Un fichier sans RGB garde l'affichage neutre. Poser la face utilise l'enveloppe convexe des points projetés sur le plan ajusté, pas un rectangle arbitraire. Le plan de travail est activé par le mécanisme natif de contexte de travail. Aucun point d'origine du relevé n'est modifié.

## Empreintes des binaires distribués

- 9c1802bc31b567dd4aa1ce9ab010e7e51e095dc42af8379b474ae6f221a9327f  lib/web/laz-perf.wasm
- 9c1802bc31b567dd4aa1ce9ab010e7e51e095dc42af8379b474ae6f221a9327f  lib/worker/laz-perf.wasm
- 9c1802bc31b567dd4aa1ce9ab010e7e51e095dc42af8379b474ae6f221a9327f  lib/node/laz-perf.wasm

## Empreintes des témoins

- 873ae900230aa2ca53b71c0f8e82bbc811248945c97e8a25011f489f637c800e  nuage-3.las
- ce3e38be0bb0be73cba7b562d608859e9646c0a7bfbda3e65ba1e80dedf38afd  nuage-3.laz
- 43903546aa9ad92ed5eb1635f820a7294ad28eca59ce01c881bf53fd13552167  nuage-7.las
- a21d93344e77998f33b02241f459035916be999141967c39d85e81ab06187c6e  nuage-7.laz

## Archive et recette de migration

Les deux migrations du lot sont `apps/api/src/db/migrations/0035_sandbox_references_laz.sql` (contrainte élargie en NOT VALID) et `0036_sandbox_references_laz_validate.sql` (validation), numéros réservés à l'intégration. Ni `init.sql`, ni 0013/0014, ni les privilèges ne sont modifiés. La validation n'a pas de prérequis nouvellement créé en tables.

Le contrôle local PostgreSQL 17 sur table isolée a rejoué les deux migrations SVG, inséré les témoins LAS/SVG avec le rôle applicatif, puis obtenu `convalidated=false` après le remplacement et `true` après validation. Le rôle applicatif a pu ajouter LAZ, tandis qu'un format inconnu a été refusé ; les deux lignes historiques sont restées présentes. Ce contrôle SQL n'est pas le parcours HTTP intégré exigé en DB-3.

Les scénarios `planche-nuage.mjs` (conservé et complété) et `planche-nuage-laz.mjs` contrôlent dans Chromium le recadrage, les deux poses du plan, l'affichage natif RGB, l'absence de requête codec pour LAS, le refus motivé des formes d'onde et la relecture des octets originaux LAZ sur le même domaine autorisé.
