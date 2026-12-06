# CG-E — plan

| Sous-lot | Contenu | État |
| --- | --- | --- |
| CG-E1 | `geodata-model/src/colorgram/rendu.ts` (`renduColorgram2D`, `rolesIndisponibles2D`, 7 tests) ; `DonneesAffichage.colorgram` ; peinture et retour aux couleurs natives dans `moteur-maplibre.ts` (attribut `data-gd-colorgram` pour la recette) ; rôles indisponibles transmis au panneau | Implémenté |
| CG-E2 | Adaptateur 3D Engine / Studio | À faire |

Correspondance 2D (calques natifs seulement) : `ground` → `gd-fond-neutre` (`background-color`) ; `studyBoundary` →
`gd-zones-remplissage`, `gd-zones-contour`, `gd-zones-points`. Végétation, voirie et bâtiments n'ont pas de calque sur
la carte 2D actuelle (fonds image ou neutre) : non rendus, et dits comme tels.
