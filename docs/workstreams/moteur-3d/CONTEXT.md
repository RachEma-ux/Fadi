# Noyau 3D partagé (moteur-3d) — Contexte

## Objectif

Donner à la web app un seul noyau 3D (three.js) réutilisable par l'Atelier, Studio, la Planche du Sandbox et les usages
nouveaux (parcours guidé par le défilement, avec éléments cliquables), au lieu d'un quatrième moteur. Décision :
[ADR-MOTEUR3D-01](../../continuity/decisions/ADR-MOTEUR3D-01.md).

## Périmètre

- Inclus : le dossier `apps/web/src/lib/moteur-3d/`, sa règle dans `scripts/frontieres.json`, puis, étape par étape, le
  déplacement des pièces communes (navigation, désignation, libération GPU, création du moteur, lecteur de scène).
- Exclus : tout changement de comportement de l'Atelier, de Studio ou de la Planche pendant les étapes 2 à 5 ; la scène
  incrémentale de Studio ; les outils de la Planche ; WebGPU par défaut ; toute production.

## Sources canoniques

- `AGENTS.md` ; `CLAUDE.md` ; `docs/architecture.md`
- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- `scripts/frontieres.json` (règles web), `scripts/check-module-deps.mjs`
- Sources 3D : `apps/web/src/modules/atelier/nouveau/vue3d/scene3d.ts`, `apps/web/src/modules/studio/vue3d/`,
  `apps/web/src/modules/sandbox/planche/vue-planche.ts`

## Contraintes

- `three` est interdit dans `packages/*` (règle « modèle pur ») : le noyau vit dans `apps/web/src/lib/`.
- Le noyau n'importe aucun module, aucune route, ni le client d'API (règle `lib/moteur-3d` de `frontieres.json`).
- Ni React ni type de l'Atelier dans le noyau : il reçoit des maillages génériques.
- three.js reste chargé à la demande : le noyau n'est importé que par des fichiers eux-mêmes chargés à la demande.
- `window.fadiMesures3D` (lu par 5 recettes e2e) garde exactement son contenu.

## Hypothèses et questions ouvertes

- Le constructeur de lots du noyau part de celui de l'Atelier (reconstruction complète) ; la scène incrémentale de Studio
  pourra le remplacer plus tard, par une décision distincte.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).
- Le périmètre additionnel est proposé pour revue selon les portes de validation. Aucun troisième moteur ni import de module métier par le noyau.

## Incrément 2D des zones GeoData

La route des zones fournit directement la géométrie, le nom, la provenance et la révision. Le plan peut donc fonctionner sans charger la scène Studio. Voir [l’audit 8.0](AUDIT-8-0.md).

Volet [MISSION DOT — FADI](MISSION-DOT-FADI.md) : audit des 18 lots, matrice des dépendances et pilotage de #682.
