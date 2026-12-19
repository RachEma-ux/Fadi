# Voie E · F22 · Contrôle d’impression et dépliage multi-faces

Branche `codex/f22-depliage-multifaces`, depuis `main@77c9e5a9`. Le report regroupe F22.2 à F22.4 dans une PR, avec un commit par lot et le trailer `Fil: Codex Voie E`. Les lots 0 et 1 sont livrés par [#652](https://github.com/RachEma-ux/Fadi/pull/652).

## Lots et ordre

| Lot | Mission et dépendances | Code historique | Effort de la feuille de route |
|---|---|---|---|
| F22.2 · M2 | Contrôler l’impression 3D. Dépend de F22.0 et du panneau Contrôle livré par #582. | `857195fe`, `8e7ff03c` dans un seul commit | L |
| F22.3 · M3 | Déplier les faces d’un volume en îlots sans recouvrement. Dépend de F22.1. | `e4a02476` | L |
| F22.4 · M3 | Réunir ou séparer les paires d’arêtes, numéroter et poser les languettes. Dépend de F22.3. | `a027c92b` | M |

[Plan général, §6](https://github.com/RachEma-ux/Fadi/blob/77c9e5a9/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L143) · [Feuille de route](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7467195629) · [Plan révisé](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871491095) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871674377)

## F22.2 · Contrôle d’impression

La commande **Impression 3D** ouvre la rubrique de Contrôle et nettoyage depuis Outils ou la porte Échanges, `Ctrl+Maj+Espace`, `Maj+I`, `Maj+D`. Le calcul travaille sur la sélection ou tout le modèle. Il indique dimensions, dépassements du plateau, étanchéité et parois fines. L’export STL du périmètre utilise les millimètres. Les plateaux, l’échelle et le seuil sont saisis. Le profil est enregistré par compte dans `sandbox_profils_impression` via `/sandbox/preferences/profils-impression`, avec la migration `0055_sandbox_profils_impression.sql` réservée provisoirement par le coordinateur.

- Modèle et worker d’impression, raccord Planche au panneau Contrôle, registre, extensions, documentation et pictogramme `hexagon-3d`.
- Route des profils, client des préférences, inventaire des tables SQL seules et de la suite DB-3, contrôle des appels du client.
- Tests de portée, géométrie, profils et concurrence. `planche-impression-3d.mjs` vérifie notamment la relecture serveur, la suppression du profil, l’annulation du contrôle et l’export STL.

## F22.3 · Dépliage

La commande **Déplier** se trouve dans Fabrication sous Échanges, `Ctrl+Maj+Espace`, `Maj+I`, `D`. Une face de départ choisie donne un aperçu des faces rabattues et des îlots. Le groupe natif peut être posé à côté de sa source, qui conserve sa géométrie. Les plis et les coupes se distinguent dans l’aperçu et dans les gabarits SVG et DXF à l’échelle 1:1.

- Noyau pur `deplier-{patron,native,recouvrement}`, couches Fabrication et export, dialogue Planche, registre et pictogramme `fold-down`.
- Tests des longueurs, trous, îlots, faces non-manifold et source intacte. `planche-deplier.mjs` vérifie la sélection, le refus motivé, la pose, l’export et l’annulation.

## F22.4 · Patron complet

La rubrique Découpe du patron présente les paires d’arêtes, le numéro commun des deux bords et les réglages de languettes. Les actions du patron respectent le placement, conservent le dernier état valide si une pose ou une réunion est refusée et s’annulent en un pas. La largeur est saisie. Les repères sont distincts des traits de coupe, ainsi que la base des languettes, qui reste un pli.

- Noyau `deplier-languettes`, extensions du patron natif, calcul d’export, panneau et tests.
- Vérifier le SVG et le DXF lors d’un contact colinéaire et des repères sur une face étroite, ainsi que la réédition et le refus après retouche. `planche-patron-complet.mjs` couvre les opérations et les deux exports.
- Garder la régression `planche-fabrication.mjs` et vérifier l’interface en anglais.

## Remise

Exécuter le build, le typecheck, npm test, le rebuild API, la vérification d’intégration à `origin/main`, puis les recettes. Contrôler le numéro de migration sur main, les PR ouvertes et les réservations. Le fil d’intégration applique les fragments Planche, traductions et CI à leurs créneaux, et exécute DB-3 au SHA exact. La CI lit les trois appels de recette pour constituer `E2E_DEFAUT`. Les résultats se rapportent exclusivement au SHA testé.
