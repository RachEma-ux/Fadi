# CG-E — plan

| Sous-lot | Contenu | État |
| --- | --- | --- |
| CG-E1 | `geodata-model/src/colorgram/rendu.ts` (`renduColorgram2D`, `rolesIndisponibles2D`, 7 tests) ; `DonneesAffichage.colorgram` ; peinture et retour aux couleurs natives dans `moteur-maplibre.ts` (attribut `data-gd-colorgram` pour la recette) ; rôles indisponibles transmis au panneau | Implémenté |
| CG-E2 | `colorgram/adaptateur.ts` : `GeoStyleResultV1`, `resultat2D` (carte 2D au format commun), `renduColorgram3D` (matériaux pour les groupes **déclarés** par la scène ; `NO_GEOMETRY` / `PROTECTED` / `UNSUPPORTED`), `creerGardeRevision`, `presentationStudio` / `actualiserPresentation` / `lirePresentationStudio` ; 7 tests (parité 2D / 3D) | Implémenté ; consommateurs 3D et Studio à brancher quand ils existent |

Correspondance 2D (calques natifs seulement) : `ground` → `gd-fond-neutre` (`background-color`) ; `studyBoundary` →
`gd-zones-remplissage`, `gd-zones-contour`, `gd-zones-points`. Végétation, voirie et bâtiments n'ont pas de calque sur
la carte 2D actuelle (fonds image ou neutre) : non rendus, et dits comme tels.
