# Mission ASP-L10 / J3 · Fragment autonome

Le fragment prépare les deux familles du plan Studio 05 P20 « Eau et risques naturels » et P21 « Réglementation et enveloppe conditionnelle ». Le résultat qualifié cite le document, son repère, la juridiction, la période, la source et sa version. Une observation eau/risque expose le scénario déclaré. Une contrainte non compensable vient d’un booléen explicite de la source.

Base `bf7e4ca348740098600a806cd604ba8151f66eea`. Dépendances L02 (`23651f83`), L04a (`35f4382e`) et L04b (`18664dcec99`) intégrées sur cette base. Effort M. [Plan Studio 05 §12](https://github.com/RachEma-ux/Fadi/blob/bf7e4ca348740098600a806cd604ba8151f66eea/Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md#L552-L571) · [Visa du fragment](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7901536938)

## Contrat

- La lecture fournit une couche et sa version exactes, la zone d’étude et sa révision, la famille et une date civile. Le serveur vérifie la zone active de l’espace personnel authentifié, les droits actuels de consultation et de calcul, la version publiée, qualifiée et non synthétique. Les lectures s’effectuent dans le même instantané en lecture seule.
- Seuls les attributs exposés entrent dans la qualification. Le filtre spatial retient un recouvrement surfacique. Les bornes civiles de validité sont inclusives. Le stock fixe la limite de 500 candidats afin qu’un périmètre trop large soit refusé dans son ensemble.
- Un refus ne révèle pas les ressources d’un autre espace. Une révision modifiée donne lieu au conflit qualifié après contrôle d’accès. Un périmètre licite sans document applicable produit une liste vide. Les méthodes de simulation hydrologique restent indisponibles.
- La phase suivante monte le panneau sur le raccord `011cdf75` et traduit les libellés au créneau du catalogue. Le libellé validé de chargement est « Chargement des constats ».

## Fichiers et validation

- Profil de données documentaires et tests unitaires dans `apps/api/src/lib/geodata/`. GeoData qualifie les attributs exposés de ses couches.
- Routeur de lecture et tests API sans base dans `apps/api/src/routes/geodata/`.
- Handoff, état et recette PostGIS dans `docs/workstreams/studio05/ASP-L10/`. Le témoin SQL relève de DB‑3 en CI.
- Cas de validation prévus pour la date, la portée, la preuve documentaire, la version exacte, la révocation des droits, les attributs non exposés, la révision de zone et le contact de bord. Vérifier les états non évalués avec des fixtures synthétiques.
