# F18 Paramétrique (Planche) — Reprise de session

Mis à jour : 2026-12-20 (UTC).

## Point de reprise

- Chantier : f18-parametrique
- Issue : https://github.com/RachEma-ux/Fadi/issues/692
- Branche de la PR F18 : `claude/project-thread-6oy8qh-f18-angles`, empilée sur `claude/project-thread-1sgn9b-f18r-f236@bd087866` (lots F18.0 à F18.6, recette F18.R, fiche A14).
- Dernier commit vérifié : à relever en début de session ; ne pas réutiliser un SHA périmé.

## Dernier état vérifié

- Lots F18.0 à F18.6 et F18.R sur la branche ; correctif E1 ci-dessous.

## Checkpoint correctif d'angle E1 (20.12.2026)

- Contrats géométriques CG v1.0 (`docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md`, branche `claude/project-thread-6oy8qh`), décision D5 : unité déclarée = unité lue.
- Témoin rouge `f2ba4c65` (3 cas rouges sur 4), correctif `c2fa3e3c` : nœud `rad` explicite, refus `unite` d'un angle en degrés lu par `sin` / `cos`. Fiche A14 mise à jour (`98b12721`).
- Preuves : `schema-parametrique-angles.test.ts` 4/4, `sandbox-planche-model` 2 835 verts, recette Worker `planche-schema-parametrique.mjs` verte, `npm run typecheck` vert.

## Checkpoint A14.1 et A14.2 (20.12.2026)

- Témoins de conformité CG v1.0 : `services-parametriques-conformite.test.ts` (9 cas) ; dispersion tracée avec `versionAlgorithme` (paquet Site 1.9.2) ; fiche A14 mise à jour (tableau de conformité, A14.3 au backlog).

## Checkpoint recettes Chromium (20.12.2026)

- PostgreSQL 16 + PostGIS local, build de la tête : `planche-editeur-schemas.mjs` (rouge déjà sur `bd087866`, réouverture avant l'écriture du brouillon ; garde ajoutée) et `planche-site-dispersion.mjs` vertes.

## Tests et preuves

- Voir le checkpoint ci-dessus ; recette navigateur F18.R : `docs/sandbox/f18-parametrique/RECETTE-F18R.md`.

## Prochaine action

- PR F18 au signal du fil « Relancer les travaux de Fadi », depuis cette branche.

## Risques et blocages

- Le dossier de continuité est créé après coup : les lots F18.0 à F18.6 sont décrits dans `f18-*.md` et `docs/sandbox/`.

## Arrêt sûr

- Aucune mutation de production. Vérifier le HEAD Git et les tests avant chaque reprise.
