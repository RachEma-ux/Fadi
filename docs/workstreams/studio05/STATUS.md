# Studio 05 — STATUS

Mis à jour : 2026-12-21 (UTC).

## État

Première paire de lots en revue de recette. J0 reste ouvert.

## Faits vérifiés

Quarante-deux écrans Chromium contrôlés sur six formats. Origine, Fin et flèches vérifiées. Voir les bilans de L00 et L01.

ASP-L10/J3 et ASP-L10-R (21.12) : profil documentaire GeoData des familles P20 et P21 et lecture API bornée, fin de validité masquée rendue indéterminée. Tests sans base verts ; recette PostGIS portée en suite DB-3 `geodata-contraintes-site-postgis.test.ts`, verte sur base locale migrée, rouge sans le correctif R. Voir ASP-L10/STATUS.md.

## Points ouverts

La comparaison pixel à pixel et les validations sur matériel mobile sont ouvertes.

## Liens de suivi

Issue #788 pour la première paire, #786 pour le plan et #787 pour ses références.

## Préconditions de clôture

Revoir les écarts visuels et la CI du dernier SHA avant de transmettre à la préproduction.
