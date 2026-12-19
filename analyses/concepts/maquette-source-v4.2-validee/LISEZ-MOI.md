# Maquette V4.2 validée « GeoData — Onglet Source »

Référence visuelle d'acceptation des lots SRC-1 et SRC-2 (concept V4.2 §6.8 et §14, décision de Roch du 7 décembre 2026). Il s'agit de la maquette citée au §15 du concept (https://claude.ai/artifact/2stzkhsugkvKbpJEqBYdbd, privée, propriété de Roch). Elle a été retrouvée le 7 décembre 2026 à 7 h 20 (heure suisse), en lisant le lien du concept pendant l'analyse de l'archive `Fadi-GeoData-Recuperation-2026-12-07.zip`.

**Elle remplace la maquette « Onglet Source (proposition) »** (`../maquette-source-proposition/`), antérieure à la validation : celle-ci montrait encore trois vues parallèles (écrans 1 et 5) et six natures (écran 8).

Les sources `.dc.html` (8 écrans), `canvas.json` et `tokens-fadi.json` ne sont pas versées (CLAUDE.md : aucun HTML de référence dans un commit). Elles sont rangées dans le dossier du projet, sous `analyses/concepts/maquette-source-v4.2-validee/`. Les captures ci-dessous en sont tirées (Chromium, 1×, taille de chaque planche) par `outils/capturer.js`. Ce script s'appuie sur `outils/rendu-dc.js`, un rendu minimal des gabarits `{{…}}` et `sc-for`.

| Écran | Capture | Concept |
|---|---|---|
| 1 · Panneau Source, quatre blocs (bureau) | `ecran-1-main.png` | §6.2 à §6.6 |
| 2 · Axe Familles déplié (lecture native, domaine C) | `ecran-2-domaine.png` | §6.3 |
| 3 · Fiche de donnée C01.02 | `ecran-3-fichesousfamille.png` | §6.4, §7.1 |
| 4 · Fiche fournisseur et produit (Sentinel-2) | `ecran-4-source.png` | §6.4 |
| 5 · Téléphone 390 px, quatre blocs | `ecran-5-mobile.png` | §6.1, §6.8 |
| 6 · Lecture métier M01–M15 et familles natives | `ecran-6-correspondance.png` | §4.1 |
| 7 · Référentiels logiques (niveau 4) | `ecran-7-famillesdonnees.png` | §4.2 |
| 8 · Axe Nature N01 à N07 | `ecran-8-nature.png` | §4.3, §4.5 |

À l'implémentation :

- Les symboles « × », « › » et « ? » de la maquette deviennent des icônes SVG (règle de Roch, pas de symbole Unicode dans l'interface).
- Toutes les valeurs affichées (comptes, produits, dates) sont lues via l'API (D-GD-29), jamais reprises de la maquette.
- L'écran 8 dit « tri préliminaire… à valider », alors que le concept V4.2 §4.3 donne ce tri pour validé le 7 décembre. C'est le concept qui fait foi : le tri est validé, et ce sont les définitions juridiques qui restent à confirmer.
