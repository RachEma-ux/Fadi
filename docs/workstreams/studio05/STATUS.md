# Studio 05 — STATUS

Mis à jour : 2026-12-21 (UTC).

## État

Les sous-parties 1 et 2 d’ASP-L06 / J2 et le raccord Présenter sont intégrés sur `84af4652`. La sous-partie 3 couvre le repli de légende dans Présenter et sa recette. [État ASP-L06](ASP-L06/STATUS.md) · [Visa du découpage](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879158082)

## Faits vérifiés

Chromium a joué la recette Studio 05 avec le nouveau contour Situation, les 36 capacités GDE et la stabilité de la mesure L05 lors d’un changement d’affichage. Les bilans de L00 et L01 conservent les preuves des quarante-deux écrans et de la navigation au clavier.

## Points ouverts

Le témoin positif de légende attend une révision persistée du résultat L05 et un fournisseur autorisé pour cette portée. La comparaison pixel à pixel et les validations sur matériel mobile restent ouvertes. Le correctif du témoin Terrain L04a est vérifié à part sur la base L05 et remis à l’intégration. [Suite légende](ASP-L06/STATUS.md#sous-partie-3--repli-de-légende) · [Correctif](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878262620)

## Liens de suivi

Issue #692 pour le plan d’exécution et les visas du lot L06. Issue #788 pour la première paire, #786 pour le plan et #787 pour ses références. [Visa L06](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877827823)

## Préconditions de clôture

Revoir les écarts visuels et la CI du dernier SHA avant de transmettre à la préproduction.

## ASP-L14 (21.12.2026), tranches a à d

- a : rattachement immuable d'une étude à un projet (migration 0116), purge avec le projet.
- b : publication figée `studio05.rapport-site/1` depuis la révision scellée, droits courants relus (0117).
- c : proposition K5 et décision de l'administrateur de Fadi, quatre yeux (0118).
- d : autorité Portfolio de Studio 05, écrite et testée, non montée (montage composite avec Studio 06 après L08c).
- Tests DB-3 écrits dans `analyse-sites-publications.test.ts`, à confirmer en CI DB-3.
- b2 : le rapport cite les cartes de récit L13a à référence enregistrée, relues avant le gel (diagramme par la
  relecture GeoData, zone Situation à sa révision) ; une carte qui ne se relit pas (dont tout résultat, non enregistré)
  refuse la publication (422 `recit_reference_unavailable`). Une étude dont une remise est approuvée ne s'archive pas
  (422 `transmission_approved`), comme Studio 06. Aucune migration.
- e : onglet Livrer d'après la maquette visée (projet, publier, publications avec voir / imprimer / export HTML,
  destinataires), sans raccourci propre ; autorité Portfolio composite (`composerAutoritesPortfolio`, 05 préfixé
  `s05-`, 06 numérique), montée à l'intégration des piles 05 et 06.
- Ouverts : montage composite dans `portfolio.ts` à l'intégration avec la pile Studio 06, index de `projet_id`
  (0119 libre).
