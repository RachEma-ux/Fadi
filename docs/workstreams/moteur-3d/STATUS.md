# Noyau 3D partagé (moteur-3d) — Statut

Mis à jour : 2026-12-03 (UTC).

## État

**Accepté** pour la décision d’architecture le 3 décembre 2026. L’étape 1 reste en PR ; aucun code 3D déplacé.

## Étape 2 — Navigation partagée, proposée

Baseline `main@3527869`. Les deux copies JavaScript/TypeScript de la navigation ont été comparées à l’octet avant extraction.
Atelier et Sandbox consomment `apps/web/src/lib/moteur-3d/navigation.ts`. Le type est défini dans ce module pur et réexporté
par les entrées UI existantes. Les valeurs par défaut et préférences restent dans leurs hôtes. Le garde Sandbox autorise
ce seul fichier en plus des bibliothèques déjà admises. CAD-07 vérifie C10 à son nouvel emplacement. Les recettes navigateur hôtes et P.118 restent à vérifier en CI.

## Faits vérifiés

- `apps/web/src/modules/atelier/nouveau/navigation.ts` et `apps/web/src/modules/sandbox/navigation.ts` sont identiques
  (100 lignes, `diff` vide sur `main@0510cf7`).
- `three` figure dans `paquetsInterdits` de la règle « modèle pur » (`scripts/frontieres.json`).
- `window.fadiMesures3D` est lu 62 fois dans 5 recettes (`apps/web/e2e/atelier-nouveau.mjs`, `atelier-canevas.mjs`,
  `atelier-complements.mjs`, `parcours-scenario.mjs`, `planche-lot-7.mjs`).
- Règle `lib/moteur-3d` ajoutée à `frontieres.json` et couverte par `scripts/check-frontieres.test.mjs` (preuves dans la PR).

## Points ouverts

- CI de la PR #559, fusion et vérification du déploiement préprod encore à confirmer.
- Étapes 2 à 6 non engagées.

## Liens de suivi

- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- Branche de tâche : `docs/558-noyau-3d-adr`
- Pull Request : [#559](https://github.com/RachEma-ux/Fadi/pull/559) (étape 1).

## Préconditions de clôture

- Six étapes fusionnées avec CI verte, acceptées par le maître d'ouvrage.
- Documentation et `HANDOFF.md` mis à jour.
