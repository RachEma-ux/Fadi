# Reprise ASP-L10 · Fragment autonome

Le routeur préparé pour `GET /geodata/api/contraintes-site` sert P20 et P21 après son montage dans GeoData. Il reçoit `zone`, `revision`, `couche`, `version`, `famille` et `date`. Une lecture porte sur une seule couche documentaire, sa version explicite et une date civile. Les champs du document, le repère, le constat, la juridiction et la période proviennent de ses attributs exposés. Le scénario source est requis pour une occurrence d’eau ou de risque.

1. Monter `contraintesSiteRouter` dans le routeur authentifié GeoData dans le créneau d’intégration.
2. Brancher les familles Eau et risques et Règles et contraintes dans Analyser sur le raccord `011cdf75`. Employer la zone d’étude active retenue et sa révision. Déclencher la lecture par une action et retirer son résultat au changement de paramètre. Reprendre « Chargement des constats » dans le catalogue au créneau du panneau.
3. Rejouer la recette Chromium du panneau avec une version et une zone révisionnées. Vérifier clause applicable, contrainte explicite, état vide, droits révoqués et révision obsolète. La simulation hydrologique reste indisponible. Les clauses affichées appellent une revue de leur applicabilité.

Les tests de profil et de route à réponses simulées s’exécutent sans base. La recette `recette-postgis.mts` utilise l’attestation DB‑3 et des tables temporaires. L’exécuter seulement dans une CI disposant de la base jetable attestée. Le profil synthétique de cette recette ne constitue pas une source de production qualifiée.

```sh
npm run test -w apps/api -- src/lib/geodata/contraintes-documentaires.test.ts src/routes/geodata/contraintes-site.test.ts
```

La recette suivante s’exécute en CI après préparation et attestation de la cible DB‑3.

```sh
NODE_ENV=test node_modules/.bin/tsx docs/workstreams/studio05/ASP-L10/recette-postgis.mts
```

[Plan §12](https://github.com/RachEma-ux/Fadi/blob/bf7e4ca348740098600a806cd604ba8151f66eea/Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md#L552-L571) · [Visa et séparation du panneau](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7901536938)
