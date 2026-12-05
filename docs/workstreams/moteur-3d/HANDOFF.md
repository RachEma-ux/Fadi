# Noyau 3D partagé (moteur-3d) — Reprise de session

Mis à jour : 2026-12-03 (UTC).

## Point de reprise

- Chantier : moteur-3d
- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- Branche / PR actives : `docs/558-noyau-3d-adr` (étape 1, ADR) ; vérifier son état sur GitHub.
- Dernier commit vérifié : à relever en début de session ; ne pas réutiliser un SHA périmé.

## Dernier état vérifié

- ADR-MOTEUR3D-01 « Accepté » le 3 décembre par le maître d’ouvrage ; règle `lib/moteur-3d` dans `frontieres.json` ; dossier `lib/moteur-3d/` pas encore créé
  (il naît à l'étape 2 avec son premier fichier).

## Prochaine action

- Vérifier la CI de la [PR #559](https://github.com/RachEma-ux/Fadi/pull/559), la fusion et la préprod.
- Après fusion de l’étape 1 et accord distinct sur l’étape 2 : déplacer `navigation.ts` dans `apps/web/src/lib/moteur-3d/`, supprimer
  les deux copies, rejouer les tests de navigation et les recettes Atelier / Planche.

Point étape 2 : branche `feat/558-navigation-partagee`, baseline `3527869`. Rejouer les recettes Atelier et Planche
sur le SHA de la PR et contrôler le chargement initial. L’étape 3 garde sa PR et son jalon propres, avec picking/GPU Studio.

## Tests et preuves

- `node scripts/check-module-deps.mjs`, `node --test scripts/check-frontieres.test.mjs`, `node scripts/check-continuity.mjs`.

## Risques et blocages

- Étape 5 (lecteur de scène) touche le cœur de la 3D de l'Atelier : comportement et mesures inchangés exigés.
- Le noyau importé hors d'un fichier chargé à la demande ferait entrer three.js dans le paquet principal.

## Arrêt sûr

- Aucune mutation de production sans autorisation. Vérifier le HEAD Git et les tests avant chaque reprise.
