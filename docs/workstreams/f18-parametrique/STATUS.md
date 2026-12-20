# F18 Paramétrique (Planche) — Statut

Mis à jour : 2026-12-20 (UTC).

## État

**Livré sur branche, non fusionné** : lots F18.0 à F18.6 et recette F18.R (`docs/sandbox/f18-parametrique/RECETTE-F18R.md`).

## Faits vérifiés

- 20.12.2026 : écart E1 des contrats géométriques CG v1.0 corrigé (degrés → `rad` explicite avant `sin` / `cos`), témoin rouge puis vert ; typecheck, tests `sandbox-planche-model` et recette Worker verts.

- 20.12.2026 : A14.1 (conformité des deux producteurs à la grille CG §12) et A14.2 (graine et version d'algorithme de la dispersion, paquet Site 1.9.2) livrés sur la branche.

- 20.12.2026 : recettes Chromium `planche-editeur-schemas` et `planche-site-dispersion` vertes en local (PostgreSQL), sur la tête de la branche.

## Points ouverts

- Fusion de la PR F18 ; la clôture d'A14 en dépend (CG v1.0, décision D6).

## Liens de suivi

- Issue : https://github.com/RachEma-ux/Fadi/issues/692
- Branche de tâche : `claude/project-thread-6oy8qh-f18-angles`.
- Pull Request : au signal de la file.

## Préconditions de clôture

- CI verte sur la tête de la PR, fusion, `HANDOFF.md` mis à jour.
