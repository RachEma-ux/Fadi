# Reprise ASP-L10 · Fragment autonome

Le routeur préparé pour `GET /geodata/api/contraintes-site` sert P20 et P21 après son montage dans GeoData. Il reçoit `zone`, `revision`, `couche`, `version`, `famille` et `date`. Une lecture porte sur une seule couche documentaire, sa version explicite et une date civile. Les champs du document, le repère, le constat, la juridiction et la période proviennent de ses attributs exposés. Le scénario source est requis pour une occurrence d’eau ou de risque.

Une date de fin renseignée et masquée rend le constat inéligible. Le résultat ajoute ces références au total `ecartes` et indique leur nombre par `motifsEcartes.fin_validite_masquee`. La date masquée reste en base. Une fin réellement absente ou nulle conserve le sens d’une période sans borne déclarée.

1. Monter `contraintesSiteRouter` dans le routeur authentifié GeoData dans le créneau d’intégration.
2. Brancher les familles Eau et risques et Règles et contraintes dans Analyser sur le raccord `011cdf75`. Employer la zone d’étude active retenue et sa révision. Déclencher la lecture par une action et retirer son résultat au changement de paramètre. Reprendre « Chargement des constats » dans le catalogue au créneau du panneau.
3. Rejouer la recette Chromium du panneau avec une version et une zone révisionnées. Vérifier clause applicable, contrainte explicite, état vide, droits révoqués et révision obsolète. La simulation hydrologique reste indisponible. Les clauses affichées appellent une revue de leur applicabilité.

## États à vérifier au raccord du panneau

- Couche ou révision omise, HTTP `400 invalid_input`. Présenter l’état non évalué et revenir à la sélection requise dans la maquette.
- Droit absent ou refusé, HTTP `404 not_found`. Conserver le 404 opaque et afficher le motif générique « Lecture indisponible pour cette révision et ces droits. » sans déduire la cause du 404.
- Révision différente, HTTP `409 revision_modifiee`. Présenter l’état non évalué pour la révision devenue caduque avec « Lecture indisponible pour cette révision et ces droits. »
- HTTP 200 avec une liste vide. Afficher « Aucun constat qualifié pour ce périmètre et cette date. » La liste vide ne prouve jamais une absence de contraintes.

Les tests du raccord couvrent les quatre correspondances entre la réponse HTTP et le motif de la maquette. [Note P2 du raccord](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7904269466)

Les tests de profil et de route à réponses simulées s’exécutent sans base. La suite `apps/api/src/routes/geodata-contraintes-site-postgis.test.ts` (inscrite au job API DB-3) utilise l’attestation DB‑3 et des tables temporaires. L’exécuter seulement dans une CI disposant de la base jetable attestée. Le profil synthétique de cette recette ne constitue pas une source de production qualifiée.

```sh
npm run test -w apps/api -- src/lib/geodata/contraintes-documentaires.test.ts src/routes/geodata/contraintes-site.test.ts
```

La recette suivante s’exécute en CI après préparation et attestation de la cible DB‑3.

```sh
npm run test -w apps/api -- src/routes/geodata-contraintes-site-postgis.test.ts
```

[Plan §12](https://github.com/RachEma-ux/Fadi/blob/bf7e4ca348740098600a806cd604ba8151f66eea/Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md#L552-L571) · [Visa et séparation du panneau](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7901536938) · [Visa du correctif de validité](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7903977850)
