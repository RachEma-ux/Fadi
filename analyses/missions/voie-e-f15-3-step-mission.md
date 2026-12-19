# Voie E · F15.3 · Import de références STEP dans la Planche

Branche `codex/f15-3-step`, départ `main@f742fca3`. Lot de poids L. Le visa reprend un extrait de la feuille de route F15 et fixe la maquette de l’import dans Formats des fabricants. [Plan général](https://github.com/RachEma-ux/Fadi/blob/f742fca3/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L141) · [Fiche préparatoire](https://github.com/RachEma-ux/Fadi/blob/926e73b9/docs/planche/missions/f15-lot-03.md) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872632315)

## Parcours et limites du lot

Dans Planche, choisir Importer puis STEP, ou ouvrir Formats des fabricants par la commande existante. Le serveur examine le fichier. Le panneau affiche l’attente, l’unité déclarée, l’arborescence, les dimensions, les solides lus et les groupes qui n’ont pas pu être représentés. Confirmer l’unité puis poser la référence. L’annulation, l’ouverture d’une autre Planche ou le refus laisse le dessin intact. IGES reçoit un motif d’indisponibilité, le noyau livré excluant son lecteur.

La géométrie dérivée est en mètres, Z vers le haut, avec des noms et placements tirés de l’assemblage. Le pipeline des fabricants construit une représentation transitoire par solide. La Planche enregistre une seule fiche de référence verrouillée, liée au STEP original archivé pour le compte. À la réouverture, la référence est reconstruite depuis l’archive. Le lot couvre la lecture et la référence privée selon le visa.

## Intégration

- `packages/geometry-exact` : lecture OCCT XCAF isolée des opérations existantes, noms, poses, unité et diagnostics. Qualification avec une géométrie asymétrique, ses poses composées et ses unités déclarées. Les tests mesurent les dimensions physiques par un chemin de relecture distinct.
- `apps/api` : lecture bornée hors du fil HTTP, réponse privée et refus typés, archive d’origine et relecture par propriétaire. Deux migrations additives mettent à jour la contrainte de formats existante et la valident ensuite. Les numéros sont réservés dans #692 avant intégration.
- `packages/sandbox-planche-model` : reconnaissance du suffixe STEP ou STP, scène pré-lue et référence canonique STEP. Le modèle reste sans dépendance.
- `apps/web` : client de références, formats des fabricants, rendu et relecture de référence. Les modifications de Planche, du catalogue FR/EN et de la CI passent aux créneaux du fil d’intégration.

## Validation

- Qualifier la conversion millimètres OCCT vers mètres Planche une fois, y compris pour les translations. Le chemin XCAF nommé conserve l’échelle du témoin, vérifiée avec les dimensions et le volume physique. Couvrir les unités connues, une déclaration ambigüe et les limites de l’assemblage.
- Vérifier la vue, la confirmation d’unité, le refus motivé, la lecture de deux solides nommés, l’absence de pose éditable et l’annulation de la référence en un pas. Sur téléphone, le traitement n’entraîne aucun chargement OCCT dans le navigateur.
- Vérifier au serveur le refus d’un IFC renommé, d’un STEP invalide et d’une lecture hors compte, la conservation des octets et la relecture après synchronisation. Les tests API sur base sont exécutés avec DB-3.
- Exécuter le cycle build, typecheck, tests, rebuild API, contrôle d’intégration et recette Chromium. Rejouer les parcours des fabricants et la compatibilité des références.

[Plan de code et réservation](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872665943) · [Import des fabricants #519](https://github.com/RachEma-ux/Fadi/pull/519) · [F15 fusionnée #775](https://github.com/RachEma-ux/Fadi/pull/775) · [Compatibilité #771](https://github.com/RachEma-ux/Fadi/pull/771)
